package app.pocket.finance;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Ponte app → widget: o JS manda o limite do mês corrente e o widget se redesenha (src/lib/widget.ts). */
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

    /** Ao sair da conta: o widget volta a pedir para abrir o app. */
    @PluginMethod
    public void clear(PluginCall call) {
        prefs().edit().clear().apply();
        LimitWidget.updateAll(getContext());
        call.resolve();
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(LimitWidget.PREFS, Context.MODE_PRIVATE);
    }
}
