export function formatRelativeTime(value) {
  if (!value) return "";
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return "";

  const diffMs = Date.now() - parsed.getTime();
  const elapsedMinutes = Math.floor(diffMs / 60000);
  if (elapsedMinutes < 1) return "Just now";
  if (elapsedMinutes < 60) return `${elapsedMinutes}m ago`;

  const elapsedHours = Math.floor(elapsedMinutes / 60);
  if (elapsedHours < 24) return `${elapsedHours}h ago`;

  const startOfDay = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const dayDiff = Math.round((startOfDay(new Date()) - startOfDay(parsed)) / 86400000);
  if (dayDiff === 1) return "Yesterday";
  if (dayDiff < 7) return `${dayDiff}d ago`;

  const elapsedDays = Math.floor(diffMs / 86400000);
  const weeks = Math.floor(elapsedDays / 7);
  if (weeks < 5) return `${weeks}w ago`;

  const months = Math.max(1, Math.floor(elapsedDays / 30));
  return `${months}mo ago`;
}
