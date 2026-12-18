package app.hivo.wa

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

/** «Сортировка чатов»: the same case as the Windows app's sort_config_keeps_known_rules_in_the_users_order. */
class SortTest {
    @Test
    fun keepsKnownRulesInTheUsersOrder() {
        val c = Hub.normalizeSort(
            JSONObject("""{"enabled":false,"rules":[{"id":"done","on":false},{"id":"hack","on":true},{"id":"done","on":true},{"id":"unread","on":false}]}"""),
        )
        val r = c.getJSONArray("rules")
        assertEquals(listOf("done", "unread", "pinned", "status", "labels"), (0 until r.length()).map { r.getJSONObject(it).getString("id") })
        assertFalse(r.getJSONObject(0).getBoolean("on"))
        assertFalse(c.getBoolean("enabled"))
        assertEquals(true, Hub.normalizeSort(JSONObject()).getBoolean("enabled"))
    }
}
