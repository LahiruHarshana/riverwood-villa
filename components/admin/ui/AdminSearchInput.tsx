import { Search } from "lucide-react";

type AdminSearchInputProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  id?: string;
  ariaLabel?: string;
  className?: string;
};

export function AdminSearchInput({ value, onChange, placeholder, id, ariaLabel, className }: AdminSearchInputProps) {
  return (
    <div className={`admin-search-field ${className || ""}`.trim()}>
      <Search className="admin-search-icon" aria-hidden />
      <input
        id={id}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel || placeholder}
        className="admin-input admin-search-input"
      />
    </div>
  );
}