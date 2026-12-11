package app.pocket.finance;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Ponte app → widgets: o JS manda o limite do mês e as contas em aberto, e os widgets se redesenham (src/lib/widget.ts). */
@CapacitorPlugin(name = "PocketWidget")
public class PocketWidgetPlugin extends Plugin {

    @PluginMethod
    public void update(PluginCall call) {
        String month = call.getString("month");
        if (month == null) {
            call.reject("month é obrigatório");
            return;
        }
        Double limit = call.getDouble("limit");
        Double used = call.getDouble("used", 0.0);
        prefs()
            .edit()
            .putString("month", month)
            .putBoolean("hasLimit", limit != null && limit > 0)
            .putFloat("limit", limit != null ? limit.floatValue() : 0f)
            .putFloat("used", used != null ? used.floatValue() : 0f)
            .apply();
        LimitWidget.updateAll(getContext());
        call.resolve();
    }

    /** Widget "A pagar": lista de contas em aberto em JSON ([{date, title, sub, value}]). */
    @PluginMethod
    public void updateBills(PluginCall call) {
        String items = call.getString("items");
        if (items == null) {
            call.reject("items é obrigatório");
            return;
        }
        prefs().edit().putString(BillsWidget.KEY_ITEMS, items).apply();
        BillsWidget.updateAll(getContext());
        call.resolve();
    }

    /** Ao sair da conta: os widgets voltam a pedir para abrir o app. */
    @PluginMethod
    public void clear(PluginCall call) {
        prefs().edit().clear().apply();
        LimitWidget.updateAll(getContext());
        BillsWidget.updateAll(getContext());
        call.resolve();
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(LimitWidget.PREFS, Context.MODE_PRIVATE);
    }
}
