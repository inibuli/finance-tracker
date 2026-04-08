export function formatCurrency(value) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatDate(value) {
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}

export function toInputDate(value) {
  return new Date(value).toISOString().slice(0, 10);
}

export function getMonthKey(dateValue) {
  const date = new Date(dateValue);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function formatMonthLabel(value) {
  const [year, month] = value.split("-");
  return new Intl.DateTimeFormat("id-ID", {
    month: "long",
    year: "numeric",
  }).format(new Date(Number(year), Number(month) - 1, 1));
}

export function buildMonthlyTrend(transactions) {
  const totals = new Map();

  transactions.forEach((transaction) => {
    const key = getMonthKey(transaction.date);
    const current = totals.get(key) ?? { income: 0, expense: 0 };

    current[transaction.type] += transaction.amount;
    totals.set(key, current);
  });

  return [...totals.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .slice(-4)
    .map(([key, value]) => ({
      label: key,
      income: value.income,
      expense: value.expense,
    }));
}

export function getFilteredTransactions(transactions, reportRange) {
  const now =
    transactions.length > 0
      ? new Date(
          Math.max(
            ...transactions.map((transaction) => new Date(transaction.date).getTime()),
          ),
        )
      : new Date();

  return transactions.filter((transaction) => {
    const date = new Date(transaction.date);
    const diffInDays = (now - date) / (1000 * 60 * 60 * 24);

    if (reportRange === "daily") {
      return diffInDays <= 1;
    }

    if (reportRange === "weekly") {
      return diffInDays <= 7;
    }

    return getMonthKey(date) === getMonthKey(now);
  });
}
