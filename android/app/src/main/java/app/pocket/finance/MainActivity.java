package app.pocket.finance;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Plugins locais precisam ser registrados antes do super.onCreate
        registerPlugin(PocketWidgetPlugin.class);
        registerPlugin(PocketPrintPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
