package com.fittracker.ride

import java.security.SecureRandom

/**
 * A recording's id: 24 lowercase hex digits, the form of a database id. The
 * page saves the recording with it as the request id, so sending the same
 * recording twice never makes two workouts.
 */
object RideIds {
    private val random = SecureRandom()
    private val HEX = "0123456789abcdef".toCharArray()
    private val VALID = Regex("^[a-f0-9]{24}$")

    fun next(): String {
        val bytes = ByteArray(12)
        random.nextBytes(bytes)
        val out = CharArray(24)
        for (i in bytes.indices) {
            val value = bytes[i].toInt() and 0xff
            out[i * 2] = HEX[value ushr 4]
            out[i * 2 + 1] = HEX[value and 0x0f]
        }
        return String(out)
    }

    /** An id of this form (a recording's, or the signed-in user's). */
    fun isValid(id: String?): Boolean = id != null && VALID.matches(id)
}
