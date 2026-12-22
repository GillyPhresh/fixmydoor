import lookup from "../../../shared/data/canada-fsa-centroids.json";
import { useId, useState } from "react";
import { examples } from "../../../shared/service-guide";
import { provinces, jurisdictionNames, cityKey } from "../../../shared/regions";
import { useDesignLanguage } from "./language";

export function postalAreas(province = "") {
  return province
    ? Object.entries(lookup.records)
        .filter(([, v]) => v.province === province)
        .map(([k]) => k)
    : [];
}
export function towns(area = "") {
  const code = provinces.find(p => p === area);
  return [
    ...new Set([
      ...(code ? examples[code] : Object.values(examples).flat()),
      ...(!code || code === "QC"
        ? [
            "Laval",
            "Longueuil",
            "Brossard",
            "Sherbrooke",
            "Lévis",
            "Trois-Rivières",
            "Châteauguay",
            "Saint-Constant",
            "Dollard-des-Ormeaux",
          ]
        : []),
    ]),
  ];
}
export function Province({
  value = "",
  required = true,
}: {
  value?: string;
  required?: boolean;
}) {
  const { local } = useDesignLanguage();
  const code = provinces.find(
    p =>
      p === value.toUpperCase() ||
      jurisdictionNames[p].some(n => cityKey(n) === cityKey(value))
  );
  return (
    <select
      name="province"
      autoComplete="address-level1"
      defaultValue={code || value}
      required={required}
    >
      <option value="">
        {local(
          "Select province or territory",
          "Choisir une province ou un territoire"
        )}
      </option>
      {!code && value && <option>{value}</option>}
      {provinces.map(p => (
        <option key={p} value={p}>
          {local(...jurisdictionNames[p])} ({p})
        </option>
      ))}
    </select>
  );
}
type Props = {
  name: string;
  value?: string;
  required?: boolean;
  type?: string;
  options?: string[];
  onPick?: (v: string) => void;
};
export function Choice({
  name,
  value = "",
  required = false,
  type = "text",
  options,
  onPick,
}: Props) {
  const { local } = useDesignLanguage();
  const choices = options || towns();
  const id = useId();
  const [selected, set] = useState(
    value && !choices.includes(value) ? "other-value" : value
  );
  const other = selected === "other-value";
  return (
    <>
      <select
        name={other ? undefined : name}
        required={required}
        value={selected}
        onChange={e => {
          const v = e.target.value;
          set(v);
          onPick?.(v === "other-value" ? "" : v);
        }}
      >
        <option value="">{local("Select", "Choisir")}</option>
        {choices.map(o => (
          <option key={o}>{o}</option>
        ))}
        <option value="other-value">
          {local("Other — enter details", "Autre — préciser")}
        </option>
      </select>
      {other && (
        <input
          aria-label={local("Other", "Autre")}
          name={name}
          id={id}
          required={required}
          defaultValue={choices.includes(value) ? "" : value}
          type={type}
          min={type === "number" ? 10 : undefined}
          max={type === "number" ? 500 : undefined}
          onChange={e => onPick?.(e.target.value)}
        />
      )}
    </>
  );
}
export function Suggestions({ id, items }: { id: string; items: string[] }) {
  return (
    <datalist id={id}>
      {items.map(v => (
        <option key={v} value={v} />
      ))}
    </datalist>
  );
}
