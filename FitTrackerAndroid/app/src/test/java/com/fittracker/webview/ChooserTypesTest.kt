package com.fittracker.webview

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ChooserTypesTest {

    /** What Android's MimeTypeMap knows on a typical phone: no type for .fit or .tcx. */
    private val known = mapOf(
        "gpx" to "application/gpx+xml",
        "jpg" to "image/jpeg",
        "png" to "image/png",
        "pdf" to "application/pdf"
    )
    private val mimeOf: (String) -> String? = { known[it] }

    @Test
    fun aWatchFileListOffersEveryFileSoFitFilesAreNeverHidden() {
        val accept = arrayOf(".fit,.tcx,.gpx,.gz,application/octet-stream,application/vnd.ant.fit,application/gpx+xml")
        val result = ChooserTypes.from(accept, mimeOf)
        assertTrue(result.mimeTypes.isEmpty())
        assertFalse(result.wantsImages)
    }

    @Test
    fun onlyGpxKnownWouldHideFitFilesSoEveryFileIsOffered() {
        val result = ChooserTypes.from(arrayOf(".gpx", ".fit"), mimeOf)
        assertTrue(result.mimeTypes.isEmpty())
    }

    @Test
    fun knownExtensionsAndTypesStayFilters() {
        val result = ChooserTypes.from(arrayOf(".jpg, .png", "image/webp"), mimeOf)
        assertEquals(listOf("image/jpeg", "image/png", "image/webp"), result.mimeTypes)
        assertTrue(result.wantsImages)
    }

    @Test
    fun imagesAskForTheCamera() {
        val result = ChooserTypes.from(arrayOf("image/*"), mimeOf)
        assertEquals(listOf("image/*"), result.mimeTypes)
        assertTrue(result.wantsImages)
    }

    @Test
    fun noListMeansEveryFileAndTheCamera() {
        val empty = ChooserTypes.from(arrayOf(""), mimeOf)
        assertTrue(empty.mimeTypes.isEmpty())
        assertTrue(empty.wantsImages)
        assertTrue(ChooserTypes.from(null, mimeOf).wantsImages)
    }

    @Test
    fun aDocumentListIsNotOfferedTheCamera() {
        val result = ChooserTypes.from(arrayOf(".pdf"), mimeOf)
        assertEquals(listOf("application/pdf"), result.mimeTypes)
        assertFalse(result.wantsImages)
    }
}
