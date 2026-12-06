package com.fittracker.webview

/**
 * What the file chooser offers for a page's `accept` list. Android filters by
 * MIME type, and it knows no type for extensions such as `.fit` or `.tcx`.
 * Turning only the known ones into types would hide the others (a list where
 * only `.gpx` is known hides every FIT file), so a list with an extension
 * Android does not know offers every file. Images still decide whether the
 * camera is offered.
 */
object ChooserTypes {

    data class Result(
        /** MIME types to filter by; empty means every file. */
        val mimeTypes: List<String>,
        /** The page asks for images (or anything), so the camera may be offered. */
        val wantsImages: Boolean
    )

    fun from(acceptTypes: Array<String>?, mimeOfExtension: (String) -> String?): Result {
        val requested = acceptTypes.orEmpty()
            .flatMap { it.split(",") }
            .map { it.trim().lowercase() }
            .filter { it.isNotEmpty() }
        if (requested.isEmpty()) return Result(emptyList(), wantsImages = true)

        val types = ArrayList<String>()
        var hasUnknown = false
        for (entry in requested) {
            when {
                entry.startsWith(".") -> {
                    val type = mimeOfExtension(entry.removePrefix("."))
                    if (type.isNullOrBlank()) hasUnknown = true else types.add(type.lowercase())
                }
                entry.contains("/") -> types.add(entry)
                else -> hasUnknown = true
            }
        }
        val distinct = types.distinct()
        val wantsImages = distinct.any { it.startsWith("image/") || it == "*/*" }
        return Result(if (hasUnknown) emptyList() else distinct, wantsImages)
    }
}
