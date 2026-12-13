import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, PATCH, OPTIONS",
};

const ORG_ENV_MAP: Record<string, { urlEnv: string; keyEnv: string }> = {
  "ORG-1": { urlEnv: "ORG_1_SUPABASE_URL", keyEnv: "ORG_1_SUPABASE_KEY" },
  "ORG-2": { urlEnv: "ORG_2_SUPABASE_URL", keyEnv: "ORG_2_SUPABASE_KEY" },
  "ORG-3": { urlEnv: "ORG_3_SUPABASE_URL", keyEnv: "ORG_3_SUPABASE_KEY" },
};

async function syncEmployeeToAssignedOrg(params: {
  orgCode: string | null;
  email: string;
  fullName: string;
  username: string;
  role: "superadmin" | "org_admin" | "staff";
  status: string;
  password?: string;
}): Promise<{ storeUserId: string | null; lastSignInAt: string | null }> {
  if (!params.orgCode) {
    return { storeUserId: null, lastSignInAt: null };
  }
  const envCfg = ORG_ENV_MAP[params.orgCode];
  if (!envCfg) return { storeUserId: null, lastSignInAt: null };

  const orgUrl = Deno.env.get(envCfg.urlEnv)?.trim();
  const orgKey = Deno.env.get(envCfg.keyEnv)?.trim();
  if (!orgUrl || !orgKey) return { storeUserId: null, lastSignInAt: null };

  const cleanUrl = orgUrl.replace(/\/$/, "");
  const orgClient = createClient(cleanUrl, orgKey);
  const { data: listed } = await orgClient.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  const targetEmail = params.email.trim().toLowerCase();
  let storeUser = (listed?.users ?? []).find(
    (u) => String(u.email ?? "").trim().toLowerCase() === targetEmail
  );

  if (!storeUser) {
    const finalPass =
      params.password && params.password.length >= 6
        ? params.password
        : `SariOrg#${Date.now().toString(36)}!`;
    const { data: created } = await orgClient.auth.admin.createUser({
      email: targetEmail,
      password: finalPass,
      email_confirm: true,
      user_metadata: {
        full_name: params.fullName,
        username: params.username,
        role: params.role,
        org_code: params.orgCode,
        status: params.status,
        synced_from_central: true,
      },
    });
    storeUser = created?.user ?? undefined;
  } else {
    await orgClient.auth.admin
      .updateUserById(storeUser.id, {
        user_metadata: {
          ...(storeUser.user_metadata ?? {}),
          full_name: params.fullName,
          username: params.username,
          role: params.role,
          org_code: params.orgCode,
          status: params.status,
        },
      })
      .catch(() => null);
  }

  if (!storeUser) return { storeUserId: null, lastSignInAt: null };

  const headers = {
    apikey: orgKey,
    Authorization: `Bearer ${orgKey}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };

  if (params.orgCode === "ORG-1" && params.role === "org_admin") {
    const checkAdm = await fetch(
      `${cleanUrl}/rest/v1/admin_users?email=eq.${encodeURIComponent(targetEmail)}&select=email`,
      { headers }
    );
    if (checkAdm.ok) {
      const existing = (await checkAdm.json()) as unknown[];
      if (existing.length === 0) {
        await fetch(`${cleanUrl}/rest/v1/admin_users`, {
          method: "POST",
          headers,
          body: JSON.stringify({ email: targetEmail }),
        });
      }
    }
  } else if (params.orgCode === "ORG-3") {
    await fetch(`${cleanUrl}/rest/v1/profiles`, {
      method: "POST",
      headers: { ...headers, Prefer: "resolution=merge-duplicates" },
      body: JSON.stringify({
        id: storeUser.id,
        email: targetEmail,
        full_name: params.fullName,
        role: params.role === "staff" ? "staff" : "admin",
      }),
    });
  }

  return {
    storeUserId: storeUser.id,
    lastSignInAt: storeUser.last_sign_in_at ?? null,
  };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Missing Authorization header" }),
        {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

    const callerClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: userError,
    } = await callerClient.auth.getUser();

    if (userError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: callerProfile } = await callerClient
      .from("profiles")
      .select("is_super_admin")
      .eq("id", user.id)
      .maybeSingle();

    if (!callerProfile?.is_super_admin) {
      return new Response(
        JSON.stringify({ error: "Super Admin access required" }),
        {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const admin = createClient(supabaseUrl, serviceRoleKey);
    const body = await req.json();

    const fullName = String(body.fullName ?? "").trim();
    const username =
      String(body.username ?? "").trim() ||
      String(body.email ?? "").split("@")[0] ||
      "staff";
    const email = String(body.email ?? "").trim().toLowerCase();
    const roleRaw = String(body.role ?? "org_admin").toLowerCase();
    const role: "superadmin" | "org_admin" | "staff" =
      roleRaw === "superadmin"
        ? "superadmin"
        : roleRaw === "staff"
          ? "staff"
          : "org_admin";
    const isSuperAdmin = role === "superadmin";
    const orgCodeRaw = String(body.orgCode ?? "ORG-1").toUpperCase();
    const orgCode = isSuperAdmin
      ? null
      : orgCodeRaw === "ORG-2" || orgCodeRaw === "ORG-3"
        ? orgCodeRaw
        : "ORG-1";
    const status = body.status === "Suspended" ? "Suspended" : "Active";

    let organizationId: string | null = null;
    if (orgCode) {
      const { data: orgRow } = await admin
        .from("organizations")
        .select("id")
        .eq("org_code", orgCode)
        .maybeSingle();
      organizationId = orgRow?.id ? String(orgRow.id) : null;
    }

    // -------------------------------------------------------------------------
    // POST: Create Staff Auth User + Profile + Sync to Assigned Org Supabase
    // -------------------------------------------------------------------------
    if (req.method === "POST") {
      if (!email || !fullName) {
        return new Response(
          JSON.stringify({ error: "Full name and email are required." }),
          {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      const sendInvite = Boolean(body.sendInvite);
      const password = String(body.password ?? "").trim();

      let userId: string | undefined;
      if (sendInvite) {
        const { data: invited, error: inviteErr } =
          await admin.auth.admin.inviteUserByEmail(email, {
            data: {
              full_name: fullName,
              username,
              role,
              org_code: orgCode,
              organization_id: organizationId,
              is_super_admin: isSuperAdmin,
              status,
            },
          });
        if (inviteErr || !invited?.user) {
          return new Response(
            JSON.stringify({
              error: inviteErr?.message ?? "Failed to send invite email.",
            }),
            {
              status: 400,
              headers: { ...corsHeaders, "Content-Type": "application/json" },
            }
          );
        }
        userId = invited.user.id;
      } else {
        const finalPassword =
          password.length >= 6 ? password : `Temp#${Date.now().toString(36)}!`;
        const { data: created, error: createErr } =
          await admin.auth.admin.createUser({
            email,
            password: finalPassword,
            email_confirm: true,
            user_metadata: {
              full_name: fullName,
              username,
              role,
              org_code: orgCode,
              organization_id: organizationId,
              is_super_admin: isSuperAdmin,
              status,
            },
          });
        if (createErr || !created?.user) {
          return new Response(
            JSON.stringify({
              error: createErr?.message ?? "Failed to create auth user.",
            }),
            {
              status: 400,
              headers: { ...corsHeaders, "Content-Type": "application/json" },
            }
          );
        }
        userId = created.user.id;
      }

      const orgLink = await syncEmployeeToAssignedOrg({
        orgCode,
        email,
        fullName,
        username,
        role,
        status,
        password: password.length >= 6 ? password : undefined,
      }).catch(() => ({ storeUserId: null, lastSignInAt: null }));

      const { data: savedProfile, error: profErr } = await admin
        .from("profiles")
        .upsert({
          id: userId,
          email,
          full_name: fullName,
          username,
          role,
          is_super_admin: isSuperAdmin,
          org_code: orgCode,
          organization_id: organizationId,
          status,
          store_user_id: orgLink.storeUserId,
          store_synced_at: new Date().toISOString(),
          store_last_sign_in_at: orgLink.lastSignInAt,
        })
        .select("*")
        .single();

      if (profErr) {
        return new Response(JSON.stringify({ error: profErr.message }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ ok: true, profile: savedProfile }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // -------------------------------------------------------------------------
    // PATCH: Update Staff Profile & Auth metadata + Sync to Assigned Org Supabase
    // -------------------------------------------------------------------------
    if (req.method === "PATCH") {
      const targetId = String(body.id ?? "").trim();
      if (!targetId) {
        return new Response(
          JSON.stringify({ error: "Staff profile id is required." }),
          {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      await admin.auth.admin
        .updateUserById(targetId, {
          email: email || undefined,
          user_metadata: {
            full_name: fullName || undefined,
            username,
            role,
            org_code: orgCode,
            organization_id: organizationId,
            is_super_admin: isSuperAdmin,
            status,
          },
        })
        .catch(() => null);

      const orgLink =
        email && fullName
          ? await syncEmployeeToAssignedOrg({
              orgCode,
              email,
              fullName,
              username,
              role,
              status,
            }).catch(() => ({ storeUserId: null, lastSignInAt: null }))
          : { storeUserId: null, lastSignInAt: null };

      const { data: updated, error: updErr } = await admin
        .from("profiles")
        .update({
          full_name: fullName || undefined,
          username,
          email: email || undefined,
          role,
          is_super_admin: isSuperAdmin,
          org_code: orgCode,
          organization_id: organizationId,
          status,
          ...(orgLink.storeUserId
            ? {
                store_user_id: orgLink.storeUserId,
                store_synced_at: new Date().toISOString(),
                store_last_sign_in_at: orgLink.lastSignInAt,
              }
            : {}),
        })
        .eq("id", targetId)
        .select("*")
        .single();

      if (updErr) {
        return new Response(JSON.stringify({ error: updErr.message }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ ok: true, profile: updated }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : "Staff management error",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
