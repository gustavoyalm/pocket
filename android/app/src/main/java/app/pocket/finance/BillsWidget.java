package app.pocket.finance;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import java.text.NumberFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Widget "A pagar": as contas em aberto dos próximos dias (faturas e contas fora do cartão), no mesmo
 * desenho da seção "Em aberto" da tela Contas a pagar — dia da semana/dia, título, "conta · vence em N dias"
 * e valor. A lista chega do app pelo PocketWidgetPlugin (JSON); o "vence em N dias" é calculado aqui, então
 * anda sozinho de um dia para o outro. Quantas linhas aparecem depende da altura do widget (1 a 5).
 */
public class BillsWidget extends AppWidgetProvider {

    static final String KEY_ITEMS = "bills_json";
    /** Janela do widget: atrasadas + o que vence até daqui a N dias */
    private static final int WINDOW_DAYS = 15;
    private static final int MAX_ROWS = 5;
    private static final String[] WEEKDAYS = { "dom", "seg", "ter", "qua", "qui", "sex", "sáb" };

    private static final int[] ROW = { R.id.bill_row0, R.id.bill_row1, R.id.bill_row2, R.id.bill_row3, R.id.bill_row4 };
    private static final int[] DIV = { 0, R.id.bill_div1, R.id.bill_div2, R.id.bill_div3, R.id.bill_div4 };
    private static final int[] WD = { R.id.bill_wd0, R.id.bill_wd1, R.id.bill_wd2, R.id.bill_wd3, R.id.bill_wd4 };
    private static final int[] DAY = { R.id.bill_day0, R.id.bill_day1, R.id.bill_day2, R.id.bill_day3, R.id.bill_day4 };
    private static final int[] TITLE = { R.id.bill_title0, R.id.bill_title1, R.id.bill_title2, R.id.bill_title3, R.id.bill_title4 };
    private static final int[] SUB = { R.id.bill_sub0, R.id.bill_sub1, R.id.bill_sub2, R.id.bill_sub3, R.id.bill_sub4 };
    private static final int[] VALUE = { R.id.bill_value0, R.id.bill_value1, R.id.bill_value2, R.id.bill_value3, R.id.bill_value4 };

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, render(context, rowsFor(manager, id)));
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        manager.updateAppWidget(id, render(context, rowsFor(manager, id)));
    }

    /** Redesenha todos os widgets colocados na tela inicial. */
    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, BillsWidget.class));
        for (int id : ids) manager.updateAppWidget(id, render(context, rowsFor(manager, id)));
    }

    /** Linhas que cabem na altura atual (cabeçalho ~40dp, linha ~46dp). */
    private static int rowsFor(AppWidgetManager manager, int id) {
        Bundle o = manager.getAppWidgetOptions(id);
        int h = o != null ? o.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 0) : 0;
        if (h <= 0) return 3;
        return Math.max(1, Math.min(MAX_ROWS, (h - 40) / 46));
    }

    private static final class Item {
        String date, title, sub;
        double value;
        int diff; // dias de hoje até o vencimento (negativo = atrasada)
    }

    static RemoteViews render(Context context, int maxRows) {
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_bills);
        v.setOnClickPendingIntent(R.id.bills_root, open(context));

        SharedPreferences p = context.getSharedPreferences(LimitWidget.PREFS, Context.MODE_PRIVATE);
        if (p.getBoolean("hidden", false)) return empty(v, "Valores ocultos", "");
        String json = p.getString(KEY_ITEMS, null);
        if (json == null) return empty(v, "Abra o pocket", "");

        List<Item> items = new ArrayList<>();
        double total = 0;
        try {
            JSONArray arr = new JSONArray(json);
            Calendar today = startOfDay(Calendar.getInstance());
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.getJSONObject(i);
                Item it = new Item();
                it.date = o.getString("date");
                it.title = o.optString("title", "");
                it.sub = o.optString("sub", "");
                it.value = o.optDouble("value", 0);
                it.diff = daysBetween(today, parse(it.date));
                if (it.diff > WINDOW_DAYS) continue;
                items.add(it);
                total += it.value;
            }
        } catch (Exception e) {
            return empty(v, "Abra o pocket", "");
        }
        items.sort((a, b) -> a.date.compareTo(b.date));

        NumberFormat money = NumberFormat.getNumberInstance(new Locale("pt", "BR"));
        money.setMinimumFractionDigits(2);
        money.setMaximumFractionDigits(2);

        v.setTextViewText(R.id.bills_title, "A pagar · " + PocketWidgetPlugin.stamp(p, "billsAt"));
        v.setTextViewText(
            R.id.bills_total,
            items.isEmpty() ? "" : items.size() + (items.size() == 1 ? " conta · " : " contas · ") + money.format(total)
        );
        if (items.isEmpty()) return empty(v, "Nada vencendo nos próximos " + WINDOW_DAYS + " dias", "");

        v.setViewVisibility(R.id.bills_list, View.VISIBLE);
        v.setViewVisibility(R.id.bills_empty, View.GONE);
        int shown = Math.min(maxRows, items.size());
        for (int i = 0; i < MAX_ROWS; i++) {
            boolean on = i < shown;
            v.setViewVisibility(ROW[i], on ? View.VISIBLE : View.GONE);
            if (i > 0) v.setViewVisibility(DIV[i], on ? View.VISIBLE : View.GONE);
            if (!on) continue;
            Item it = items.get(i);
            Calendar d = parse(it.date);
            v.setTextViewText(WD[i], it.diff < 0 ? "atras." : WEEKDAYS[d.get(Calendar.DAY_OF_WEEK) - 1]);
            v.setTextViewText(DAY[i], String.format(Locale.US, "%02d", d.get(Calendar.DAY_OF_MONTH)));
            v.setTextViewText(TITLE[i], it.title);
            v.setTextViewText(SUB[i], (it.sub.isEmpty() ? "" : it.sub + " · ") + when(it.diff));
            v.setTextViewText(VALUE[i], money.format(it.value));
        }
        // Linha a mais que não coube: avisa no total
        if (items.size() > shown) {
            v.setTextViewText(
                R.id.bills_total,
                "+" + (items.size() - shown) + " · " + items.size() + " contas · " + money.format(total)
            );
        }
        v.setContentDescription(R.id.bills_root, items.size() + " contas a pagar nos próximos dias, total " + money.format(total));
        return v;
    }

    private static RemoteViews empty(RemoteViews v, String text, String total) {
        v.setViewVisibility(R.id.bills_list, View.GONE);
        v.setViewVisibility(R.id.bills_empty, View.VISIBLE);
        v.setTextViewText(R.id.bills_empty, text);
        if (!total.isEmpty()) v.setTextViewText(R.id.bills_total, total);
        v.setContentDescription(R.id.bills_root, "A pagar: " + text);
        return v;
    }

    private static String when(int d) {
        if (d < 0) return "venceu há " + (-d) + (d == -1 ? " dia" : " dias");
        if (d == 0) return "vence hoje";
        if (d == 1) return "vence amanhã";
        return "vence em " + d + " dias";
    }

    private static Calendar parse(String iso) {
        Calendar c = Calendar.getInstance();
        c.clear();
        c.set(Integer.parseInt(iso.substring(0, 4)), Integer.parseInt(iso.substring(5, 7)) - 1, Integer.parseInt(iso.substring(8, 10)));
        return c;
    }

    private static Calendar startOfDay(Calendar c) {
        Calendar d = Calendar.getInstance();
        d.clear();
        d.set(c.get(Calendar.YEAR), c.get(Calendar.MONTH), c.get(Calendar.DAY_OF_MONTH));
        return d;
    }

    private static int daysBetween(Calendar a, Calendar b) {
        return (int) Math.round((b.getTimeInMillis() - a.getTimeInMillis()) / 86_400_000.0);
    }

    /** Abre o app em Contas a pagar (o JS trata app.pocket.finance://contas-a-pagar). */
    private static PendingIntent open(Context context) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse("app.pocket.finance://contas-a-pagar"), context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, 1, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
