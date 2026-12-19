package com.nutshop.printer

import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothSocket
import java.io.IOException
import java.io.OutputStream
import java.util.UUID

class BluetoothPrinterService {
    private val SPP_UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")
    private var socket: BluetoothSocket? = null
    private var outputStream: OutputStream? = null
    private var connectedAddress: String? = null

    enum class Status { DISCONNECTED, CONNECTING, CONNECTED, PRINTING, ERROR }
    var status: Status = Status.DISCONNECTED
        private set

    fun getPairedPrinters(): List<Map<String, String>> {
        val adapter = BluetoothAdapter.getDefaultAdapter() ?: return emptyList()
        return adapter.bondedDevices.map { device ->
            mapOf("name" to (device.name ?: "Unknown"), "address" to device.address)
        }
    }

    @Throws(IOException::class)
    fun connect(address: String) {
        disconnect()
        status = Status.CONNECTING
        val adapter = BluetoothAdapter.getDefaultAdapter()
            ?: throw IOException("Bluetooth not available on this device")
        val device: BluetoothDevice = adapter.getRemoteDevice(address)
        adapter.cancelDiscovery()
        socket = device.createRfcommSocketToServiceRecord(SPP_UUID)
        try {
            socket!!.connect()
        } catch (e: IOException) {
            // Fallback: try reflection method for some devices
            try {
                val method = device.javaClass.getMethod("createRfcommSocket", Int::class.java)
                socket = method.invoke(device, 1) as BluetoothSocket
                socket!!.connect()
            } catch (e2: Exception) {
                status = Status.ERROR
                throw IOException("Failed to connect: ${e.message}")
            }
        }
        outputStream = socket!!.outputStream
        connectedAddress = address
        status = Status.CONNECTED
    }

    @Throws(IOException::class)
    fun printBytes(data: ByteArray) {
        val stream = outputStream ?: throw IOException("Not connected to printer")
        status = Status.PRINTING
        try {
            stream.write(data)
            stream.flush()
            status = Status.CONNECTED
        } catch (e: IOException) {
            status = Status.ERROR
            throw e
        }
    }

    fun disconnect() {
        try { outputStream?.close() } catch (_: Exception) {}
        try { socket?.close() } catch (_: Exception) {}
        outputStream = null
        socket = null
        connectedAddress = null
        status = Status.DISCONNECTED
    }

    fun isConnected(): Boolean = status == Status.CONNECTED || status == Status.PRINTING

    fun reconnect() {
        val addr = connectedAddress ?: return
        try { connect(addr) } catch (_: Exception) {
            status = Status.ERROR
        }
    }

    fun getConnectedAddress(): String? = connectedAddress
}
