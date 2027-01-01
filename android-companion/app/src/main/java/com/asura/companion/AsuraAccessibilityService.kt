package com.asura.companion

import android.accessibilityservice.AccessibilityService
import android.view.accessibility.AccessibilityEvent

/**
 * Optional, transparent Accessibility Service placeholder.
 * - Disabled by default; user must explicitly opt in via Android Accessibility Settings.
 * - Configured with canRetrieveWindowContent="false" and canPerformGestures="false"
 *   so it cannot silently scrape screen text, passwords, or bypass OS security prompts.
 */
class AsuraAccessibilityService : AccessibilityService() {

    companion object {
        @Volatile
        var isEnabledByUser: Boolean = false
            private set
    }

    override fun onServiceConnected() {
        super.onServiceConnected()
        isEnabledByUser = true
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // Only transparent, user-approved actions should be added here.
    }

    override fun onInterrupt() {
        // No background state held.
    }

    override fun onDestroy() {
        isEnabledByUser = false
        super.onDestroy()
    }
}
