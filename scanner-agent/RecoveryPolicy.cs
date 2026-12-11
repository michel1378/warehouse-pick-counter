namespace ScannerAgent;
internal sealed class RecoveryPolicy
{
    private int _attempt;
    public bool EverReady { get; private set; }
    public void Ready() { EverReady = true; _attempt = 0; }
    public int Attempt => _attempt;
    public static bool Configuration(HttpRequestException ex) => ex.StatusCode is System.Net.HttpStatusCode.Unauthorized or System.Net.HttpStatusCode.Forbidden or System.Net.HttpStatusCode.NotFound or System.Net.HttpStatusCode.UnprocessableEntity || ex is AgentApiException { Code: "schema_mismatch" };
    public int Fail(HttpRequestException ex) => Configuration(ex) ? 60 : new[] { 1, 2, 5, 10, 15 }[Math.Min(_attempt++, 4)];
}
internal static class QueueDelivery
{
    public static void Validate(ScanEvent item, ScanResponse response)
    {
        // A server without stock support can reject a KK code as a carrier barcode.
        // Such a reply must never discard the queued inventory movement.
        if (!response.Acknowledged || response.EventId != item.EventId || response.StockMode != item.StockMode
            || response.Result is not ("counted" or "duplicate" or "rejected") || string.IsNullOrEmpty(response.Reason))
            throw new HttpRequestException("Некорректное подтверждение скана");
    }

    public static async Task Deliver(ScanEvent item, Func<ScanEvent,Task<ScanResponse>> send, Func<ScanEvent,ScanResponse,Task> acknowledge) {
        var response = await send(item);
        Validate(item, response);
        await acknowledge(item, response);
    }
}

internal static class ShiftRecovery
{
    public static async Task<ShiftState> Fetch(Func<Task<ShiftState>> fetch) {
        var state = await fetch();
        if (state.Status is not ("none" or "active" or "paused" or "finished") || (state.Status is "active" or "paused" && state.Id is null)) throw new HttpRequestException("Invalid shift state");
        return state;
    }
}

internal static class ScanFeedback
{
    public static string? LocalNotice(string barcode, string mode)
    {
        if (barcode == "KK-000000000000") return "Пробная этикетка считана. Остатки прежние.";
        if (mode == "web" && BarcodePolicy.IsStock(barcode)) return "QR через сайт · агент пропустил этикетку вещи.";
        return null;
    }

    public static string? Rejection(RawScan scan, bool dialogOpen, bool uncertain, bool busy, bool active) {
        if (scan.Error is not null) return "Ошибка сканера: " + scan.Error;
        if (dialogOpen) return "Отклонён: закройте окно входа/настроек";
        if (BarcodePolicy.Type(scan.Barcode) == "invalid") return "Отклонён: недопустимый формат штрихкода";
        if (uncertain) return "Отклонён: состояние смены проверяется. Повторите после восстановления связи";
        if (scan.RawCharCount < 2 || scan.ElapsedMs > 1500 || scan.AverageIntervalMs > 50) return "Отклонён: ручной ввод";
        if (busy || !active) return "Отклонён: сначала начните или продолжите смену";
        return null;
    }
}
internal static class EmployeeSwitch
{
    public static ShiftState Apply(AgentConfig machine, EmployeeSession employee, int pending) {
        if (pending != 0) throw new InvalidOperationException("Pending scans must synchronize before employee change");
        machine.EmployeeIdentifier = employee.Id;
        return new ShiftState { EmployeeName = employee.Name };
    }
}
