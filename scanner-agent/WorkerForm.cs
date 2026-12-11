namespace ScannerAgent;

internal sealed class WorkerForm : Form
{
    private readonly Label _employee = V("—"), _orders = V("0"), _earnings = V("0 ₽"), _scanner = V("Отключён"), _server = V("Подключаемся…"), _timer = V("Смена не начата"), _median = V("—"), _pending = V("Очередь: проверяем…"), _notice = V(""), _last = V("—");
    private readonly Button _start = new() { Text = "Начать смену", AutoSize = true }, _pause = new() { Text = "Пауза", AutoSize = true }, _resume = new() { Text = "Продолжить", AutoSize = true }, _finish = new() { Text = "Завершить смену", AutoSize = true }, _settings = new() { Text = "Настройки", AutoSize = true };
    private readonly ListBox _history = new() { Dock = DockStyle.Bottom, Height = 90, HorizontalScrollbar = true };
    private readonly Button _picking = new() { Text = "Сборка", AutoSize = true };
    private readonly Button _returning = new() { Text = "Возвраты", AutoSize = true };
    private readonly Button _web = new() { Text = "QR через сайт", AutoSize = true };
    private readonly Button _grouping = new() { Text = "Несколько вещей в заказе", AutoSize = true };
    private readonly Label _modeTitle = V("");
    public string StockMode { get; private set; } = "pick";
    public Guid? StockOrderId { get; private set; }
    public event Action<string>? ModeChanged;
    public string NoticeText => _notice.Text;
    public string PendingText => _pending.Text;
    public event Action<string>? ShiftActionRequested;
    public event Action? SettingsRequested;
    public void SetScanner(string state) { _scanner.Text = state; _scanner.ForeColor = state == "Готов" ? Color.Green : Color.DarkOrange; }
    private bool _busy, _checking;
    private ShiftState _state = new();
    public string ServerText => _server.Text;
    public string ShiftText => _timer.Text;
    public bool PauseEnabled => _pause.Enabled;
    public void SetBusy(bool busy) { _busy = busy; UpdateButtons(); }
    private void UpdateButtons() {
        var enabled = !_busy && !_checking;
        _start.Enabled = enabled && (_state.Status is "none" or "finished");
        _pause.Enabled = enabled && _state.Status == "active";
        _resume.Enabled = enabled && _state.Status == "paused";
        _finish.Enabled = enabled && (_state.Status is "active" or "paused");
        _settings.Enabled = !_busy && !_checking;
        var active = enabled && _state.Status == "active" && _state.Id.HasValue;
        _picking.Enabled = active && StockMode != "pick";
        _returning.Enabled = active && StockMode != "return" && StockOrderId is null;
        _web.Enabled = active && StockMode != "web" && StockOrderId is null;
        _grouping.Enabled = active && StockMode == "pick";
    }

    private void SelectMode(string mode, bool grouped = false)
    {
        StockMode = mode;
        StockOrderId = grouped ? Guid.NewGuid() : null;
        var (title, hint, color) = mode switch {
            "return" => ("Возвраты", "QR возвращает вещь в наличие", Color.Firebrick),
            "web" => ("QR через сайт", "агент пропускает QR вещей", Color.DarkOrange),
            _ when grouped => ("Сборка", "все QR вещей в одном заказе", Color.DarkGreen),
            _ => ("Сборка", "QR списывает вещь из наличия", Color.DarkGreen)
        };
        _modeTitle.Text = $"{title} · {hint}";
        _modeTitle.ForeColor = color;
        _grouping.Text = grouped ? "Завершить заказ" : "Несколько вещей в заказе";
        _grouping.ForeColor = grouped ? Color.DarkGreen : SystemColors.ControlText;
        if (grouped) title = "Сборка нескольких вещей";
        Text = $"{title} · ScannerAgent v{AgentLog.Version}";
        UpdateButtons();
        ModeChanged?.Invoke(title);
    }

    // The scanner behaves like a keyboard. Its trailing Enter must never click
    // the focused mode or shift button, even when the agent is in front.
    protected override bool ProcessCmdKey(ref Message msg, Keys keyData) =>
        (keyData & Keys.KeyCode) == Keys.Enter || base.ProcessCmdKey(ref msg, keyData);

    public WorkerForm()
    {
        _settings.Text = "Сменить сотрудника";
        var area = Screen.PrimaryScreen?.WorkingArea ?? new Rectangle(0, 0, 1200, 800);
        Width = 490; Height = Math.Min(710, area.Height - 32); MinimumSize = new Size(380, 430); StartPosition = FormStartPosition.Manual;
        Location = new Point(area.Right - Width - 16, area.Top + 16);
        var grid = new TableLayoutPanel { Dock = DockStyle.Fill, Padding = new Padding(16), ColumnCount = 2, RowCount = 14, AutoScroll = true };
        grid.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 48)); grid.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 52));
        _modeTitle.Font = new Font(Font, FontStyle.Bold);
        grid.Controls.Add(_modeTitle, 0, 0); grid.SetColumnSpan(_modeTitle, 2);
        var modes = new FlowLayoutPanel { Dock = DockStyle.Fill, AutoSize = true };
        modes.Controls.AddRange([_picking, _returning, _web, _grouping]);
        modes.SetFlowBreak(_web, true);
        grid.Controls.Add(modes, 0, 1); grid.SetColumnSpan(modes, 2);
        _picking.Click += (_, _) => SelectMode("pick");
        _returning.Click += (_, _) => SelectMode("return");
        _web.Click += (_, _) => SelectMode("web");
        _grouping.Click += (_, _) => SelectMode("pick", StockOrderId is null);
        Add(grid, 2, "Сотрудник", _employee); Add(grid, 3, "Заказов сегодня", _orders); Add(grid, 4, "Заработано сегодня", _earnings); Add(grid, 5, "Сканер", _scanner); Add(grid, 6, "Сервер", _server); Add(grid, 7, "Текущая смена", _timer); Add(grid, 8, "Медианное время сборки сегодня", _median);
        Add(grid, 9, "Последний заказ", _last); grid.Controls.Add(_pending, 0, 10); grid.SetColumnSpan(_pending, 2); _notice.Font = new Font(Font, FontStyle.Bold); grid.Controls.Add(_notice, 0, 11); grid.SetColumnSpan(_notice, 2);
        var buttons = new FlowLayoutPanel { Dock = DockStyle.Fill, AutoSize = true }; buttons.Controls.AddRange([_start, _pause, _resume, _finish, _settings]); grid.Controls.Add(buttons, 0, 12); grid.SetColumnSpan(buttons, 2);
        var top = new CheckBox { Text = "Поверх остальных окон", AutoSize = true }; top.CheckedChanged += (_, _) => TopMost = top.Checked; grid.Controls.Add(top, 0, 13); grid.SetColumnSpan(top, 2); Controls.Add(grid); Controls.Add(_history);
        _start.Click += (_, _) => ShiftActionRequested?.Invoke("start"); _pause.Click += (_, _) => ShiftActionRequested?.Invoke("pause"); _resume.Click += (_, _) => ShiftActionRequested?.Invoke("resume"); _finish.Click += (_, _) => ShiftActionRequested?.Invoke("finish"); _settings.Click += (_, _) => SettingsRequested?.Invoke();
        FormClosing += (_, e) => { if (e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; Hide(); } };
        SelectMode("pick");
        SetShift(new ShiftState());
    }
    private static Label V(string text) => new() { Text = text, AutoSize = true, Anchor = AnchorStyles.Left };
    private static void Add(TableLayoutPanel g, int row, string title, Control value) { g.Controls.Add(new Label { Text = title, AutoSize = true, ForeColor = Color.DimGray, Anchor = AnchorStyles.Left }, 0, row); g.Controls.Add(value, 1, row); }
    public void SetConnection(bool online) { _server.Text = online ? "Подключён" : "Нет связи"; _server.ForeColor = online ? Color.Green : Color.Firebrick; }
    public void SetAuthorizationError() { _server.Text = "Ошибка авторизации"; _server.ForeColor = Color.Firebrick; }
    public void SetQueueError() { _pending.Text = "Очередь: ошибка чтения"; _pending.ForeColor = Color.Firebrick; }
    public void SetShiftChecking() { _checking = true; _timer.Text = "Проверяем…"; UpdateButtons(); }
    public void SetPending(int count) { _pending.Text = count == 0 ? "Все данные синхронизированы" : $"Ожидают отправки: {count}"; _pending.ForeColor = count == 0 ? Color.Green : Color.DarkOrange; }
    public void SetServerState(ConnectionState state) { _server.Text = state switch { ConnectionState.Connected => "Готов", ConnectionState.NoInternet => "Временно недоступен", ConnectionState.ServerUnavailable => "Временно недоступен", ConnectionState.AuthorizationError => "Ошибка конфигурации / токена", ConnectionState.NotFound => "Ошибка конфигурации / токена", ConnectionState.ServerError => "Временно недоступен", _ => "Подключаемся…" }; _server.ForeColor = state == ConnectionState.Connected ? Color.Green : Color.Firebrick; }
    private static string WorkDuration(double seconds) { var value = TimeSpan.FromSeconds(Math.Max(0, Math.Round(seconds))); return value.TotalHours >= 1 ? $"{(int)value.TotalHours}:{value.Minutes:00}:{value.Seconds:00}" : $"{value.Minutes:00}:{value.Seconds:00}"; }
    public void SetScan(ScanResponse r) { if (r.Result == "counted") _last.Text = r.LastIntervalSeconds.HasValue ? WorkDuration(r.LastIntervalSeconds.Value) : "Засчитан"; _orders.Text = r.OrdersToday.ToString(); _earnings.Text = $"{r.EarningsToday:N2} ₽"; _median.Text = r.MedianIntervalSeconds.HasValue ? WorkDuration(r.MedianIntervalSeconds.Value) : "—"; _notice.Text = r.Result switch { "counted" when r.LastIntervalSeconds.HasValue => $"+1 заказ · Последний заказ: {WorkDuration(r.LastIntervalSeconds.Value)}", "counted" => "+1 заказ", "duplicate" => "Дубликат — не засчитан", _ => "Отклонён: " + (r.Message.Length > 0 ? r.Message : r.Reason) }; _notice.ForeColor = r.Result == "counted" ? Color.Green : Color.Firebrick; RecordNotice(_notice.Text); }
    public void SetNotice(string value, bool error = false) { _notice.Text = value; _notice.ForeColor = error ? Color.Firebrick : Color.Green; RecordNotice(value); }
    public void SetStockScan(ScanResponse response)
    {
        var operation = response.StockMode == "return" ? "Возврат" : "Сборка";
        var accepted = response.Result == "counted";
        var message = string.IsNullOrWhiteSpace(response.Message) ? response.Reason : response.Message;
        SetNotice($"{operation} · {message}", !accepted);
    }
    private void RecordNotice(string value) { _history.Items.Insert(0, DateTime.Now.ToString("HH:mm:ss") + " " + value); if (_history.Items.Count > 200) _history.Items.RemoveAt(200); }
    public void SetShift(ShiftState s)
    {
        if (s.Status != "active" || s.Id != _state.Id) SelectMode("pick");
        _state = s; _checking = false; _employee.Text = s.EmployeeName; _orders.Text = s.Orders.ToString();
        _earnings.Text = $"{s.Earnings:N2} ₽";
        _median.Text = s.MedianIntervalSeconds.HasValue ? WorkDuration(s.MedianIntervalSeconds.Value) : "—";
        UpdateButtons(); UpdateTimer(s);
    }
    public void UpdateTimer(ShiftState s) { if (_checking) return; if (s.Status is "none" or "finished") { _timer.Text = "Смена не начата"; return; } var seconds = s.ActiveSeconds; if (s.Status == "active" && s.StartedAt.HasValue) seconds = Math.Max(seconds, (long)(DateTimeOffset.UtcNow - s.StartedAt.Value).TotalSeconds - s.PauseSeconds); var t = TimeSpan.FromSeconds(seconds); _timer.Text = s.Status == "paused" ? $"Пауза · работал {t:hh\\:mm\\:ss}" : $"Работает {t:hh\\:mm\\:ss}"; }
    public void ShowFront() { if (!Visible) Show(); if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal; Activate(); BringToFront(); }
}
