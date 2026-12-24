import React from "react";

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/**
 * Month and Year as two dropdowns, in place of the browser's month picker.
 * value / onChange use "YYYY-MM"; with `filter`, also "YYYY" (a whole year) and "" (any month).
 *   filter:   "All months" / "All years" choices; picking a month without a year uses this year
 *   minMonth: "YYYY-MM"; earlier months of that year are shown but can't be picked
 *   years:    the year choices (the value's own year is always added)
 */
const MonthYearSelect = ({ value = "", onChange, filter = false, minMonth = "", years, className = "", invalid = false }) => {
  const [year = "", month = ""] = (value || "").split("-");
  const thisYear = new Date().getFullYear();
  const yearList = [...new Set([...(years || [thisYear - 1, thisYear, thisYear + 1]), ...(year ? [Number(year)] : [])])].sort();
  const [minYear, minMon] = (minMonth || "").split("-");

  const pick = (y, m) => {
    if (filter) onChange(y && m ? `${y}-${m}` : m ? `${thisYear}-${m}` : y || "");
    else onChange(y && m ? `${y}-${m}` : "");
  };
  const box = `${className} ${invalid ? "border-red-500" : ""}`;

  return (
    <div className="flex gap-2">
      <select className={box} value={month} onChange={(e) => pick(year, e.target.value)} aria-label="Month">
        {(filter || !month) && <option value="">{filter ? "All months" : "Month"}</option>}
        {MONTH_NAMES.map((name, i) => {
          const m = String(i + 1).padStart(2, "0");
          const tooEarly = !!minMonth && year === minYear && m < minMon;
          return <option key={m} value={m} disabled={tooEarly}>{name}</option>;
        })}
      </select>
      <select className={box} value={year} onChange={(e) => pick(e.target.value, month)} aria-label="Year">
        {(filter || !year) && <option value="">{filter ? "All years" : "Year"}</option>}
        {yearList.map((y) => (
          <option key={y} value={String(y)} disabled={!!minYear && String(y) < minYear}>{y}</option>
        ))}
      </select>
    </div>
  );
};

export default MonthYearSelect;
