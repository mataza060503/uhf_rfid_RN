package com.anonymous.former_rfid_scanner

import android.util.Log
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule

import com.anonymous.former_rfid_scanner.uhf.Reader 
import com.anonymous.former_rfid_scanner.uhf.PowerUtils

import com.rfid.trans.ReadTag
import com.rfid.trans.TagCallback

class RfidScannerModule(reactContext: ReactApplicationContext) : 
    ReactContextBaseJavaModule(reactContext), TagCallback {

    companion object {
        const val NAME = "RfidScanner"
        const val TAG = "RfidScannerModule"
        const val EVENT_TAG_SCANNED = "onTagScanned"
        const val EVENT_CONNECTION_STATUS = "onConnectionStatusChange"
        const val EVENT_ERROR = "onError"
        const val DEV_PORT = "/dev/ttyHS1"
    }

    // Track seen tags for unique filtering in continuous mode
    private val seenTags = mutableSetOf<String>()
    private var uniqueTagsOnly = false

    override fun getName(): String = NAME

    private fun sendEvent(eventName: String, eventData: Any?) {
        try {
            if (reactApplicationContext.hasActiveCatalystInstance()) {
                reactApplicationContext
                    .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    .emit(eventName, eventData)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error sending event", e)
        }
    }

    override fun tagCallback(readTag: ReadTag) {
        try {
            val epc = readTag.epcId?.uppercase() ?: ""
            if (epc.isNotEmpty()) {
                // Check if we should filter duplicates
                if (uniqueTagsOnly) {
                    if (seenTags.contains(epc)) {
                        // Already seen this tag, skip it
                        return
                    }
                    seenTags.add(epc)
                }

                val params = Arguments.createMap().apply {
                    putString("tagId", epc)
                    putInt("rssi", readTag.rssi)
                    readTag.memId?.let { putString("memId", it.uppercase()) }
                }
                sendEvent(EVENT_TAG_SCANNED, params)
            }
        } catch (e: Exception) {
            Log.e(TAG, "Error processing tag callback", e)
        }
    }

    override fun StopReadCallBack() {
        sendEvent(EVENT_CONNECTION_STATUS, "SCAN_STOPPED")
    }

    @ReactMethod
    fun init(promise: Promise) {
        Log.d(TAG, "Initializing RFID SDK...")
        try {
            PowerUtils.powerCtrl(PowerUtils.VCC_PSAM_UP)
            Thread.sleep(500)
            Reader.rrlib.SetCallBack(this)
            sendEvent(EVENT_CONNECTION_STATUS, "POWER_ON")
            promise.resolve(true)
        } catch (e: Exception) {
            Log.e(TAG, "Init failed", e)
            promise.reject("INIT_EXCEPTION", e.message, e)
        }
    }

    @ReactMethod
    fun connect(promise: Promise) {
        Log.d(TAG, "Connecting to $DEV_PORT...")
        Thread {
            try {
                var result = Reader.rrlib.Connect(DEV_PORT, 57600, 1)
                
                if (result != 0) {
                    Log.d(TAG, "57600 failed, trying 115200...")
                    result = Reader.rrlib.Connect(DEV_PORT, 115200, 1)
                }

                if (result == 0) {
                    try {
                        val param = Reader.rrlib.GetInventoryPatameter()
                        param.Session = 1
                        Reader.rrlib.SetInventoryPatameter(param)
                    } catch (e: Exception) {
                        Log.w(TAG, "Failed to set default params: ${e.message}")
                    }
                    
                    Reader.rrlib.SetCallBack(this@RfidScannerModule)
                    sendEvent(EVENT_CONNECTION_STATUS, "CONNECTED")
                    promise.resolve(true)
                } else {
                    sendEvent(EVENT_CONNECTION_STATUS, "DISCONNECTED")
                    promise.reject("CONN_FAILED", "Could not connect (Result: $result)")
                }
            } catch (e: Exception) {
                promise.reject("CONN_EXCEPTION", e.message, e)
            }
        }.start()
    }

    @ReactMethod
    fun disconnect(promise: Promise) {
        try {
            PowerUtils.powerCtrl(PowerUtils.VCC_PSAM_DOWN)
            sendEvent(EVENT_CONNECTION_STATUS, "DISCONNECTED")
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("DISCONN_EXCEPTION", e.message, e)
        }
    }

    @ReactMethod
    fun startScan(mode: String, uniqueOnly: Boolean, promise: Promise) {
        try {
            Log.d(TAG, "Starting scan - Mode: $mode, UniqueOnly: $uniqueOnly")
            
            // Reset seen tags for new scan session
            seenTags.clear()
            uniqueTagsOnly = uniqueOnly

            val result = when (mode) {
                "SINGLE" -> {
                    // Single scan mode
                    Reader.rrlib.ScanRfid()
                }
                "CONTINUOUS" -> {
                    // Continuous scan mode
                    Reader.rrlib.StartRead()
                }
                else -> {
                    promise.reject("INVALID_MODE", "Mode must be SINGLE or CONTINUOUS")
                    return
                }
            }

            if (result == 0) {
                promise.resolve(true)
            } else {
                promise.reject("SCAN_FAILED", "StartRead returned error: $result")
            }
        } catch (e: Exception) {
            Log.e(TAG, "Start scan error", e)
            promise.reject("SCAN_START_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun stopScan(promise: Promise) {
        try {
            Reader.rrlib.StopRead()
            seenTags.clear() // Clear seen tags when stopping
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("SCAN_STOP_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun clearSeenTags(promise: Promise) {
        try {
            seenTags.clear()
            Log.d(TAG, "Cleared seen tags")
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("CLEAR_TAGS_ERR", e.message, e)
        }
    }

    @ReactMethod
    fun setPower(powerLevel: Int, promise: Promise) {
        try {
            val result = Reader.rrlib.SetRfPower(powerLevel.toByte())
            if (result == 0) {
                promise.resolve(true)
            } else {
                promise.reject("SET_POWER_FAILED", "Error: $result")
            }
        } catch (e: Exception) {
            promise.reject("SET_POWER_EXCEPTION", e.message, e)
        }
    }

    @ReactMethod
    fun readTagData(
        tagId: String, 
        memoryBank: Int, 
        wordPtr: Int, 
        length: Int, 
        password: String, 
        promise: Promise
    ) {
        Thread {
            try {
                val data = Reader.rrlib.ReadData_G2(
                    tagId,
                    memoryBank.toByte(),
                    wordPtr,
                    length.toByte(),
                    password
                )

                if (data != null) {
                    promise.resolve(data)
                } else {
                    promise.reject("READ_FAILED", "Read returned null")
                }
            } catch (e: Exception) {
                promise.reject("READ_EXCEPTION", e.message, e)
            }
        }.start()
    }

    @ReactMethod
    fun writeTagData(
        tagId: String, 
        memoryBank: Int, 
        wordPtr: Int, 
        dataHex: String, 
        password: String, 
        promise: Promise
    ) {
        Thread {
            try {
                val result = Reader.rrlib.WriteData_G2(
                    dataHex,
                    tagId,
                    memoryBank.toByte(),
                    wordPtr,
                    password
                )

                if (result == 0) {
                    promise.resolve(true)
                } else {
                    promise.reject("WRITE_FAILED", "Error: $result")
                }
            } catch (e: Exception) {
                promise.reject("WRITE_EXCEPTION", e.message, e)
            }
        }.start()
    }

    @ReactMethod
    fun writeEPC(newEpc: String, password: String, promise: Promise) {
        Thread {
            try {
                val result = Reader.rrlib.WriteEPC_G2(newEpc, password)
                if (result == 0) {
                    promise.resolve(true)
                } else {
                    promise.reject("WRITE_EPC_FAILED", "Error: $result")
                }
            } catch (e: Exception) {
                promise.reject("WRITE_EPC_EXCEPTION", e.message, e)
            }
        }.start()
    }
    
    @ReactMethod
    fun addListener(eventName: String) {}

    @ReactMethod
    fun removeListeners(count: Int) {}
}