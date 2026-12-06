package com.fittracker.ride

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RideIdsTest {

    @Test
    fun idsAre24LowercaseHexDigitsAndDiffer() {
        val ids = (1..200).map { RideIds.next() }
        ids.forEach { assertTrue(it, RideIds.isValid(it)) }
        assertEquals(200, ids.toSet().size)
    }

    @Test
    fun checksTheForm() {
        assertTrue(RideIds.isValid("64a1f0c2b3d4e5f6a7b8c9d0"))
        assertFalse(RideIds.isValid("64A1F0C2B3D4E5F6A7B8C9D0"))
        assertFalse(RideIds.isValid("64a1f0c2b3d4e5f6a7b8c9d"))
        assertFalse(RideIds.isValid(null))
        assertFalse(RideIds.isValid(""))
    }
}
