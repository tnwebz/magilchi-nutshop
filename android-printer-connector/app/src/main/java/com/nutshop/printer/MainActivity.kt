package com.nutshop.printer

import android.content.Intent
import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity

// Entry point: immediately launch WebViewActivity
class MainActivity : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        startActivity(Intent(this, WebViewActivity::class.java))
        finish()
    }
}
