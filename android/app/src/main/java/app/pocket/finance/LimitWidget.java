package app.pocket.finance;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.RectF;
import android.net.Uri;
import android.widget.RemoteViews;
import java.util.Calendar;
import java.util.Locale;

/**
 * Widget 2x2 "Limite do mês" (design/novo/codigo/WidgetLimite.dc.html).
 * Anel = quanto do limite já foi; traço = onde deveria estar pelo dia do mês. Sem valores em R$.
 * Os dados (mês, limite, usado) chegam do app pelo PocketWidgetPlugin; os dias são calculados aqui,
 * então o "faltam N dias" e o traço andam mesmo sem abrir o app.
 */
public class LimitWidget extends AppWidgetProvider {

    static final String PREFS = "pocket_widget";
    private static final String[] MONTHS = { "jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez" };

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, render(context));
    }

    /** Redesenha todos os widgets colocados na tela inicial. */
    static void updateAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, LimitWidget.class));
        if (ids.length == 0) return;
        RemoteViews views = render(context);
        for (int id : ids) manager.updateAppWidget(id, views);
    }

    private static final class Palette {
        final int fg, mute, track, ok, warn, bad, tick;

        Palette(boolean dark) {
            fg = dark ? 0xFFF1F2F4 : 0xFF16171A;
            mute = dark ? 0xFFA2A7B1 : 0xFF5E636D;
            track = dark ? 0xFF33353C : 0xFFE3E5EA;
            ok = dark ? 0xFFE8EAEE : 0xFF1F2126;
            warn = dark ? 0xFFF2B544 : 0xFFC27C00;
            bad = dark ? 0xFFFF6B66 : 0xFFD93A33;
            tick = 0xFF8B919D;
        }
    }

    static RemoteViews render(Context context) {
        boolean dark =
            (context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        Palette c = new Palette(dark);
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_limit);

        Calendar now = Calendar.getInstance();
        int year = now.get(Calendar.YEAR);
        int monthIdx = now.get(Calendar.MONTH);
        String current = String.format(Locale.US, "%04d-%02d", year, monthIdx + 1);
        int day = now.get(Calendar.DAY_OF_MONTH);
        int days = now.getActualMaximum(Calendar.DAY_OF_MONTH);
        int daysLeft = days - day;
        float elapsed = day * 100f / days;

        v.setTextViewText(R.id.widget_title, "Limite de " + MONTHS[monthIdx]);
        v.setTextColor(R.id.widget_title, c.fg);
        v.setOnClickPendingIntent(R.id.widget_root, openLimit(context));

        SharedPreferences p = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        if (p.getBoolean("hidden", false)) return empty(context, v, c, "oculto", "Abra o pocket", elapsed);
        String month = p.getString("month", null);
        boolean hasLimit = p.getBoolean("hasLimit", false);
        float limit = p.getFloat("limit", 0f);
        float used = p.getFloat("used", 0f);

        // Sem dados deste mês (nunca abriu o app, ou virou o mês): pede para abrir
        if (month == null || !month.equals(current)) {
            return empty(context, v, c, "", "Abra o pocket", elapsed);
        }
        if (!hasLimit || limit <= 0) {
            return empty(context, v, c, "sem limite", "Toque para definir", elapsed);
        }

        int usedPct = Math.round(used / limit * 100f);
        boolean over = usedPct > 100;
        int free = Math.max(0, 100 - usedPct);
        boolean ahead = usedPct > elapsed + 3;
        boolean tight = !over && (free <= 10 || ahead);
        int ring = over ? c.bad : tight ? c.warn : c.ok;

        String foot = over
            ? "Limite estourado"
            : ahead ? "Acima do ritmo" : daysLeft == 0 ? "Último dia" : daysLeft == 1 ? "Falta 1 dia" : "Faltam " + daysLeft + " dias";

        v.setTextViewText(R.id.widget_big, over ? "+" + (usedPct - 100) + "%" : free + "%");
        v.setTextColor(R.id.widget_big, over ? c.bad : c.fg);
        v.setTextViewText(R.id.widget_small, over ? "acima" : "livre");
        v.setTextColor(R.id.widget_small, c.mute);
        v.setTextViewText(R.id.widget_foot, foot + " · " + PocketWidgetPlugin.stamp(p, "limitAt"));
        v.setTextColor(R.id.widget_foot, over ? c.bad : tight ? c.warn : c.mute);
        v.setImageViewBitmap(R.id.widget_ring, ring(context, c, ring, Math.min(usedPct, 100) / 100f, elapsed));
        v.setContentDescription(
            R.id.widget_root,
            over ? "Limite do mês estourado em " + (usedPct - 100) + "%" : free + "% do limite do mês livre"
        );
        return v;
    }

    private static RemoteViews empty(Context context, RemoteViews v, Palette c, String small, String foot, float elapsed) {
        v.setTextViewText(R.id.widget_big, "—");
        v.setTextColor(R.id.widget_big, c.mute);
        v.setTextViewText(R.id.widget_small, small);
        v.setTextColor(R.id.widget_small, c.mute);
        v.setTextViewText(R.id.widget_foot, foot);
        v.setTextColor(R.id.widget_foot, c.mute);
        v.setImageViewBitmap(R.id.widget_ring, ring(context, c, c.ok, 0f, elapsed));
        v.setContentDescription(R.id.widget_root, "Limite do mês: " + foot);
        return v;
    }

    /** Anel de 96dp (raio 40, traço 9) com o arco usado e o traço do "esperado para hoje". */
    private static Bitmap ring(Context context, Palette c, int color, float shown, float elapsed) {
        float density = Math.min(context.getResources().getDisplayMetrics().density, 3f);
        int size = Math.round(96 * density);
        Bitmap bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bmp);
        canvas.scale(density, density);

        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(9);
        paint.setColor(c.track);
        canvas.drawCircle(48, 48, 40, paint);

        if (shown > 0) {
            paint.setColor(color);
            paint.setStrokeCap(Paint.Cap.ROUND);
            canvas.drawArc(new RectF(8, 8, 88, 88), -90, shown * 360f, false, paint);
        }

        double a = Math.toRadians(elapsed / 100f * 360f - 90f);
        paint.setColor(c.tick);
        paint.setStrokeWidth(2.5f);
        paint.setStrokeCap(Paint.Cap.ROUND);
        canvas.drawLine(
            (float) (48 + 33 * Math.cos(a)),
            (float) (48 + 33 * Math.sin(a)),
            (float) (48 + 47 * Math.cos(a)),
            (float) (48 + 47 * Math.sin(a)),
            paint
        );
        return bmp;
    }

    /** Abre o app na tela do limite (o JS trata app.pocket.finance://limite). */
    private static PendingIntent openLimit(Context context) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse("app.pocket.finance://limite"), context, MainActivity.class);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
