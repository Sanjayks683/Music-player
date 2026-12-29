package app.afterglow.translate

/** Which language a song is in, judged over all of it: one line of a song proves little. */
object Language {
    /** The identifier reads no more than this much at a time. */
    private const val PIECE = 200
    private const val PIECES = 5

    /** A few pieces of text from the whole song, each line at most once. */
    fun samples(lines: List<String>): List<String> {
        val pieces = ArrayList<String>()
        val piece = StringBuilder()
        for (l in lines.map(String::trim).filter(String::isNotEmpty).distinct()) {
            if (piece.isNotEmpty() && piece.length + l.length > PIECE) {
                pieces += piece.toString()
                piece.clear()
            }
            if (piece.isNotEmpty()) piece.append('\n')
            piece.append(l)
        }
        if (piece.isNotEmpty()) pieces += piece.toString()
        if (pieces.size <= PIECES) return pieces
        return List(PIECES) { pieces[it * (pieces.size - 1) / (PIECES - 1)] }
    }

    /**
     * [guess] is what the page read from the everyday words, or empty. It wins a close call, because the identifier
     * knows letters but not that this is a song.
     */
    fun pick(votes: List<Map<String, Float>>, guess: String): String {
        val sum = HashMap<String, Float>()
        for (v in votes) for ((code, sure) in v) if (code != "und") sum.merge(plain(code), sure, Float::plus)
        val best = sum.maxByOrNull { it.value } ?: return guess
        val share = best.value / votes.size.coerceAtLeast(1)
        return when {
            guess.isNotEmpty() && (sum[guess] ?: 0f) >= best.value / 3 -> guess
            share >= 0.5f -> best.key
            else -> guess.ifEmpty { if (share >= 0.3f) best.key else "" }
        }
    }

    /** The two halves of ML Kit don't agree on every code. */
    fun plain(code: String) = when (code) {
        "iw" -> "he"
        "in" -> "id"
        "nb" -> "no"
        "fil" -> "tl"
        else -> code
    }
}
