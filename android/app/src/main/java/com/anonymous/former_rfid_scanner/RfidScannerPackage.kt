package com.anonymous.former_rfid_scanner

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager
import java.util.Collections

class RfidScannerPackage : ReactPackage {

    // Step 1: Provide a list of Native Modules
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> {
        // This is where you register your module!
        return listOf(RfidScannerModule(reactContext))
    }

    // Step 2: Provide a list of View Managers (Not needed for this module, return empty)
    override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> {
        return Collections.emptyList()
    }
}