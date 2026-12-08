type Props = {
  rows: Array<{ day: string; successful: number; duplicates: number }>;
  from: string;
  to: string;
  timeZone: string;
  error?: boolean;
};

function formatDay(day: string) {
  // The server already supplies a warehouse calendar date, not a timestamp.
  const [year, month, date] = day.split("-");
  return `${date}.${month}.${year}`;
}

export function EmployeeDailyStats({ rows, from, to, timeZone, error = false }: Props) {
  const days = rows.filter(row => row.successful > 0 || row.duplicates > 0)
    .sort((a, b) => b.day.localeCompare(a.day));
  const total = days.reduce((sum, row) => ({
    successful: sum.successful + row.successful,
    duplicates: sum.duplicates + row.duplicates,
  }), { successful: 0, duplicates: 0 });

  return <section aria-labelledby="employee-daily-stats-heading" style={{ marginTop: 32 }}>
    <h2 id="employee-daily-stats-heading">По дням</h2>
    <p className="period">{formatDay(from)} - {formatDay(to)} · Время склада: {timeZone === "Europe/Moscow" ? "Москва (МСК)" : timeZone}</p>
    <p>Дубли - попытки повторного сканирования ранее учтённого заказа. Показаны дни, в которые были заказы или дубли.</p>
    {error ? <p className="error" role="alert">Не удалось загрузить статистику по дням. Обновите страницу.</p>
      : days.length ? <div className="table-wrap"><table>
        <thead><tr><th scope="col">Дата</th><th scope="col">Собрано заказов</th><th scope="col">Дубли</th></tr></thead>
        <tbody>{days.map(row => <tr key={row.day}>
          <td>{formatDay(row.day)}</td>
          <td>{row.successful.toLocaleString("ru-RU")}</td>
          <td>{row.duplicates.toLocaleString("ru-RU")}</td>
        </tr>)}</tbody>
        <tfoot><tr>
          <th scope="row">Итого за выбранный период</th>
          <td><strong>{total.successful.toLocaleString("ru-RU")}</strong></td>
          <td><strong>{total.duplicates.toLocaleString("ru-RU")}</strong></td>
        </tr></tfoot>
      </table></div>
        : <p>За выбранный период собранных заказов и дублей нет.</p>}
  </section>;
}
