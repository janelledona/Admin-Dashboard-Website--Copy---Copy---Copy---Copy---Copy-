import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

function csvCell(value: unknown): string {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

function csvRow(values: unknown[]): string {
  return values.map(csvCell).join(",") + "\n";
}

const BATCH_SIZE = 1000;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing Authorization header" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("is_super_admin")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile?.is_super_admin) {
      return new Response(JSON.stringify({ error: "Super Admin access required" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const url = new URL(req.url);
    let exportType = url.searchParams.get("type") ?? "orders";
    if (req.method === "POST") {
      try {
        const body = await req.json();
        if (body?.type) exportType = String(body.type);
      } catch {
        // Fallback to query parameter
      }
    }

    const allowedTypes = [
      "orders",
      "products",
      "customers",
      "purchase_orders",
      "transactions",
    ];
    if (!allowedTypes.includes(exportType)) {
      return new Response(
        JSON.stringify({ error: `Invalid type. Allowed: ${allowedTypes.join(", ")}` }),
        {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const encoder = new TextEncoder();

    const stream = new ReadableStream({
      async start(controller) {
        try {
          controller.enqueue(encoder.encode("\ufeff"));

          if (exportType === "orders") {
            controller.enqueue(
              encoder.encode(
                csvRow([
                  "Order Number",
                  "Date",
                  "Customer",
                  "Email",
                  "Department",
                  "Status",
                  "Revenue",
                  "Cost",
                  "Profit",
                ])
              )
            );

            let offset = 0;
            while (true) {
              const { data, error } = await supabase
                .from("orders")
                .select(
                  "order_number, date, customer_name, customer_email, department, status, total, cost_total, created_at"
                )
                .order("created_at", { ascending: false })
                .range(offset, offset + BATCH_SIZE - 1);

              if (error) throw error;
              if (!data || data.length === 0) break;

              for (const o of data) {
                const rev = Number(o.total ?? 0);
                const cost = Number(o.cost_total ?? 0);
                controller.enqueue(
                  encoder.encode(
                    csvRow([
                      o.order_number,
                      o.date ?? String(o.created_at ?? "").slice(0, 10),
                      o.customer_name,
                      o.customer_email,
                      o.department,
                      o.status,
                      rev,
                      cost,
                      rev - cost,
                    ])
                  )
                );
              }

              if (data.length < BATCH_SIZE) break;
              offset += BATCH_SIZE;
            }
          } else if (exportType === "products") {
            controller.enqueue(
              encoder.encode(
                csvRow([
                  "ID",
                  "Product",
                  "SKU",
                  "Category",
                  "Department",
                  "Price",
                  "Cost",
                  "Margin",
                  "Stock",
                ])
              )
            );

            let offset = 0;
            while (true) {
              const { data, error } = await supabase
                .from("products")
                .select("id, name, sku, category, department, price, cost, stock")
                .order("created_at", { ascending: false })
                .range(offset, offset + BATCH_SIZE - 1);

              if (error) throw error;
              if (!data || data.length === 0) break;

              for (const p of data) {
                const price = Number(p.price ?? 0);
                const cost = Number(p.cost ?? 0);
                controller.enqueue(
                  encoder.encode(
                    csvRow([
                      p.id,
                      p.name,
                      p.sku ?? "",
                      p.category ?? "",
                      p.department ?? "",
                      price,
                      cost,
                      price - cost,
                      p.stock ?? 0,
                    ])
                  )
                );
              }

              if (data.length < BATCH_SIZE) break;
              offset += BATCH_SIZE;
            }
          } else if (exportType === "customers") {
            controller.enqueue(
              encoder.encode(
                csvRow([
                  "Customer ID",
                  "Org",
                  "Full Name",
                  "Email",
                  "Phone",
                  "Tier Status",
                  "Account Balance (PHP)",
                  "Department",
                  "Created At",
                ])
              )
            );

            let offset = 0;
            while (true) {
              const { data, error } = await supabase
                .from("customers")
                .select(
                  "customer_code, org_code, full_name, email, phone, tier_status, account_balance, department, created_at"
                )
                .order("org_code", { ascending: true })
                .order("customer_code", { ascending: true })
                .range(offset, offset + BATCH_SIZE - 1);

              if (error) throw error;
              if (!data || data.length === 0) break;

              for (const c of data) {
                controller.enqueue(
                  encoder.encode(
                    csvRow([
                      c.customer_code ?? "",
                      c.org_code ?? "",
                      c.full_name,
                      c.email,
                      c.phone ?? "",
                      c.tier_status ?? "Active",
                      c.account_balance ?? 0,
                      c.department ?? "",
                      c.created_at ?? "",
                    ])
                  )
                );
              }

              if (data.length < BATCH_SIZE) break;
              offset += BATCH_SIZE;
            }
          } else if (exportType === "transactions") {
            controller.enqueue(
              encoder.encode(
                csvRow([
                  "Transaction ID",
                  "Occurred At",
                  "Organization",
                  "Customer ID",
                  "Customer Name",
                  "Type",
                  "Description",
                  "Amount",
                  "Currency",
                  "Payment Method",
                  "Status",
                  "Reference #",
                ])
              )
            );

            let offset = 0;
            while (true) {
              const { data, error } = await supabase
                .from("transactions")
                .select(
                  "transaction_code, occurred_at, org_code, customer_code, customer_name, type, description, amount, currency, payment_method, status, reference_no"
                )
                .order("occurred_at", { ascending: false })
                .range(offset, offset + BATCH_SIZE - 1);

              if (error) throw error;
              if (!data || data.length === 0) break;

              for (const t of data) {
                controller.enqueue(
                  encoder.encode(
                    csvRow([
                      t.transaction_code,
                      t.occurred_at,
                      t.org_code,
                      t.customer_code,
                      t.customer_name,
                      t.type,
                      t.description,
                      t.amount,
                      t.currency,
                      t.payment_method,
                      t.status,
                      t.reference_no ?? "",
                    ])
                  )
                );
              }

              if (data.length < BATCH_SIZE) break;
              offset += BATCH_SIZE;
            }
          } else if (exportType === "purchase_orders") {
            controller.enqueue(
              encoder.encode(
                csvRow(["PO Number", "Date", "Supplier", "Status", "Total"])
              )
            );

            let offset = 0;
            while (true) {
              const { data, error } = await supabase
                .from("purchase_orders")
                .select("po_number, date, supplier_name, status, total")
                .order("created_at", { ascending: false })
                .range(offset, offset + BATCH_SIZE - 1);

              if (error) throw error;
              if (!data || data.length === 0) break;

              for (const po of data) {
                controller.enqueue(
                  encoder.encode(
                    csvRow([
                      po.po_number,
                      po.date,
                      po.supplier_name,
                      po.status,
                      po.total,
                    ])
                  )
                );
              }

              if (data.length < BATCH_SIZE) break;
              offset += BATCH_SIZE;
            }
          }

          controller.close();
        } catch (err) {
          controller.error(err);
        }
      },
    });

    const today = new Date().toISOString().slice(0, 10);
    return new Response(stream, {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="sari-smart-${exportType}-${today}.csv"`,
      },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: err instanceof Error ? err.message : "Export failed",
      }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
