package app.versememorizer;

import android.app.WallpaperManager;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.drawable.Drawable;

/**
 * Material You dynamic color. Samples the device wallpaper for its dominant
 * hue and re-hues the app's Material 3 baseline palette to match it, returning
 * a JSON map of CSS variable names -> hex colors for the light and dark
 * schemes. When no usable wallpaper color is found the web app simply keeps
 * its built-in M3 baseline palette (nothing is returned as "available").
 */
public final class MaterialTheme {

    /* {cssVar, lightHex, darkHex, rehue?} — chromatic M3 roles follow the
       wallpaper; semantic roles (ok/bad/warn) keep their baseline hues. */
    private static final String[][] ROLES = {
        {"--accent",               "#6750A4", "#D0BCFF", "1"},
        {"--accent-soft",          "#E8DEF8", "#4A4458", "1"},
        {"--primary-container",    "#EADDFF", "#4F378B", "1"},
        {"--on-primary-container", "#21005D", "#EADDFF", "1"},
        {"--rubric",               "#7D5260", "#EFB8C8", "1"},
        {"--rubric-soft",          "#FFD8E4", "#633B48", "1"},
        {"--ok",                   "#386641", "#A5D6A7", "0"},
        {"--ok-soft",              "#BCF0C6", "#1E3A24", "0"},
        {"--bad",                  "#B3261E", "#F2B8B5", "0"},
        {"--bad-soft",             "#F9DEDC", "#8C1D18", "0"},
        {"--warn",                 "#6B5900", "#E6C067", "0"},
        {"--warn-soft",            "#FBE7B0", "#4A3B1A", "0"},
    };

    private MaterialTheme() {}

    /** JSON: {"available":bool,"light":{...},"dark":{...}} */
    public static String paletteJson(Context c) {
        float hue = -1;
        try { hue = wallpaperHue(c); } catch (Throwable ignored) { hue = -1; }
        StringBuilder sb = new StringBuilder();
        sb.append("{\"available\":").append(hue >= 0);
        for (int scheme = 0; scheme < 2; scheme++) {
            sb.append(scheme == 0 ? ",\"light\":{" : ",\"dark\":{");
            for (int i = 0; i < ROLES.length; i++) {
                String hex = scheme == 0 ? ROLES[i][1] : ROLES[i][2];
                boolean rehue = "1".equals(ROLES[i][3]) && hue >= 0;
                String out = rehue ? rehue(hex, hue) : hex;
                sb.append(i > 0 ? "," : "")
                  .append('"').append(ROLES[i][0]).append("\":\"").append(out).append('"');
            }
            sb.append('}');
        }
        sb.append('}');
        return sb.toString();
    }

    /** Replace a color's hue, keeping its saturation and value (M3 keeps tone). */
    private static String rehue(String hex, float hueDeg) {
        int rgb = Color.parseColor(hex);
        float[] hsv = new float[3];
        Color.RGBToHSV((rgb >> 16) & 0xFF, (rgb >> 8) & 0xFF, rgb & 0xFF, hsv);
        hsv[0] = hueDeg;
        return String.format("#%06X", Color.HSVToColor(hsv) & 0xFFFFFF);
    }

    /** Dominant wallpaper hue in degrees, or -1 when nothing usable is found. */
    private static float wallpaperHue(Context c) {
        WallpaperManager wm = (WallpaperManager) c.getSystemService(Context.WALLPAPER_SERVICE);
        if (wm == null) return -1;
        Drawable d = wm.getDrawable();            // deprecated on 31+ but universally works
        if (d == null) return -1;
        int size = 48;
        Bitmap bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bmp);
        d.setBounds(0, 0, size, size);
        d.draw(canvas);
        int[] px = new int[size * size];
        bmp.getPixels(px, 0, size, 0, 0, size, size);
        float[] weight = new float[36];          // hue histogram, saturated pixels only
        for (int p : px) {
            int r = (p >> 16) & 0xFF, g = (p >> 8) & 0xFF, b = p & 0xFF;
            float[] hsv = new float[3];
            Color.RGBToHSV(r, g, b, hsv);
            if (hsv[1] < 0.15f || hsv[2] < 0.2f || hsv[2] > 0.97f) continue; // grays/blacks/whites
            int idx = (int) (hsv[0] / 10f) % 36;
            weight[idx] += hsv[1] * hsv[2];
        }
        int best = -1;
        float bestW = 0.5f;                      // require a minimum amount of color energy
        for (int i = 0; i < 36; i++) {
            if (weight[i] > bestW) { bestW = weight[i]; best = i; }
        }
        if (best < 0) return -1;
        return best * 10f + 5f;
    }
}