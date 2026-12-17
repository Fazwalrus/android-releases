import base64
import json
import unittest
from unittest.mock import patch
import server

BASE = {"text": {"title": "Old"}, "links": {"support": {"label": "Support", "url": "https://example.org"}}, "steps": [{"text": "Boot", "command": ""}]}
EDIT = {**BASE, "text": {"title": "New"}}

class EditorTests(unittest.TestCase):
    def test_bad_values(self):
        for url in ("javascript:alert(1)", "http://example.org", "https://user@example.org", "https://example.org/a b"):
            with self.assertRaises(ValueError):
                server.validate({**BASE, "links": {"support": {"label": "Support", "url": url}}}, BASE)
        with self.assertRaises(ValueError):
            server.validate({**BASE, "text": {"unexpected": "x"}}, BASE)

    @patch("server.api")
    def test_pr_only(self, api):
        api.side_effect = [{"object": {"sha": "commit"}}, {"sha": "file", "content": base64.b64encode(json.dumps(BASE).encode())}, {}, {}, {"html_url": "https://github.com/Fazwalrus/android-releases/pull/1"}]
        self.assertTrue(server.draft("token", EDIT, "file")["url"].endswith("/1"))
        requests = [c.args for c in api.call_args_list]
        self.assertEqual(requests[2][2]["sha"], "commit")
        branch = requests[3][2]["branch"]
        self.assertTrue(branch.startswith("site-draft/"))
        self.assertTrue(requests[3][0].endswith("/contents/content/site.json"))
        self.assertEqual(requests[4][2]["base"], "main")
        self.assertTrue(requests[4][2]["draft"])
        self.assertEqual(requests[4][2]["head"], branch)

    @patch("server.api")
    @patch("server.load_content", return_value=(BASE, "new", "commit"))
    def test_stale_has_no_writes(self, read, api):
        with self.assertRaises(ValueError):
            server.draft("token", EDIT, "old")
        api.assert_not_called()

    @patch("server.api", return_value={"id": 123})
    def test_reject_nonowner(self, api):
        with patch.object(server, "OWNER", 94541768, create=True), patch.object(server.Handler, "send_json") as output:
            server.Handler.accept_token(server.Handler.__new__(server.Handler), "token")
            self.assertEqual(output.call_args.args[0], 403)

if __name__ == "__main__":
    unittest.main()
