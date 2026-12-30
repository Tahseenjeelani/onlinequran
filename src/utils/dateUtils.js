// src/utils/dateUtils.js
//
// Small date helpers shared by the teacher tools (notes + result cards).
// Dates are stored as plain "YYYY-MM-DD" strings so they sort and print
// predictably without timezone surprises.

/** Local calendar date as "YYYY-MM-DD". */
export const todayIsoDate = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

/** "YYYY-MM-DD" -> "26 Dec 2026" (falls back to the raw value). */
export const formatIsoDate = isoDate => {
  if (!isoDate) return '';
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};
