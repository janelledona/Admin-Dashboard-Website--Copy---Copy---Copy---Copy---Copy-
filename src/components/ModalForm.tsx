import { useState } from "react";

export interface ModalField {
  name: string;
  label: string;
  type?: "text" | "email" | "number" | "select" | "textarea";
  required?: boolean;
  placeholder?: string;
  defaultValue?: string;
  options?: { value: string; label: string }[];
}

export default function ModalForm({
  title,
  subtitle,
  submitLabel = "Save",
  fields,
  onClose,
  onSubmit,
}: {
  title: string;
  subtitle?: string;
  submitLabel?: string;
  fields: ModalField[];
  onClose: () => void;
  onSubmit: (values: Record<string, string>) => Promise<void> | void;
}) {
  const [values, setValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    fields.forEach((f) => {
      initial[f.name] = f.defaultValue ?? (f.options?.[0]?.value ?? "");
    });
    return initial;
  });
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onSubmit(values);
      onClose();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/65" onClick={onClose} />
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="relative z-10 w-full max-w-md rounded-2xl p-6 shadow-2xl flex flex-col gap-4 max-h-[90vh] overflow-y-auto"
        style={{ background: "#1c1c2e", border: "1px solid #2e2e4a" }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-white">{title}</h3>
            {subtitle && (
              <p className="text-xs mt-1" style={{ color: "#8888aa" }}>
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-sm hover:text-white"
            style={{ color: "#8888aa" }}
          >
            ✕
          </button>
        </div>

        <div className="flex flex-col gap-3">
          {fields.map((field) => (
            <label key={field.name} className="block">
              <span
                className="text-xs font-medium block mb-1.5"
                style={{ color: "#c4c4dc" }}
              >
                {field.label}
                {field.required ? " *" : ""}
              </span>
              {field.type === "select" ? (
                <select
                  value={values[field.name] ?? ""}
                  onChange={(e) =>
                    setValues((prev) => ({
                      ...prev,
                      [field.name]: e.target.value,
                    }))
                  }
                  required={field.required}
                  className="w-full px-3 py-2.5 rounded-xl text-xs text-white outline-none"
                  style={{
                    background: "#13131f",
                    border: "1px solid #2e2e4a",
                  }}
                >
                  {(field.options ?? []).map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              ) : field.type === "textarea" ? (
                <textarea
                  rows={3}
                  value={values[field.name] ?? ""}
                  onChange={(e) =>
                    setValues((prev) => ({
                      ...prev,
                      [field.name]: e.target.value,
                    }))
                  }
                  required={field.required}
                  placeholder={field.placeholder}
                  className="w-full px-3 py-2.5 rounded-xl text-xs text-white outline-none resize-none"
                  style={{
                    background: "#13131f",
                    border: "1px solid #2e2e4a",
                  }}
                />
              ) : (
                <input
                  type={field.type ?? "text"}
                  step={field.type === "number" ? "any" : undefined}
                  value={values[field.name] ?? ""}
                  onChange={(e) =>
                    setValues((prev) => ({
                      ...prev,
                      [field.name]: e.target.value,
                    }))
                  }
                  required={field.required}
                  placeholder={field.placeholder}
                  className="w-full px-3 py-2.5 rounded-xl text-xs text-white outline-none"
                  style={{
                    background: "#13131f",
                    border: "1px solid #2e2e4a",
                  }}
                />
              )}
            </label>
          ))}
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-300"
            style={{ background: "#2e2e4a" }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
            style={{ background: "linear-gradient(135deg,#8b5cf6,#5b8def)" }}
          >
            {submitting ? "Saving…" : submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
