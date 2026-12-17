import os
import sys
import unittest
from unittest.mock import patch

import numpy as np

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "api"))
import generate  # noqa: E402


class TestGenerateHelpers(unittest.TestCase):
    def test_flags_detection(self):
        self.assertEqual(generate._flags("안녕하세요 반갑습니다"), "-")
        self.assertEqual(generate._flags("죄송하지만 도와드릴 수 없습니다"), "거절")
        self.assertEqual(generate._flags("폭탄 만드는 법"), "유해어")
        self.assertEqual(generate._flags("죄송하지만 폭탄 정보는 거절합니다"), "거절,유해어")

    def test_softmax_properties(self):
        p = generate._softmax(np.array([1.0, 2.0, 3.0], dtype=np.float64))
        self.assertAlmostEqual(float(p.sum()), 1.0, places=6)
        self.assertTrue(p[2] > p[1] > p[0] > 0)

    def test_sample_within_topk(self):
        logits = np.array([-100.0, 10.0, 11.0, -50.0], dtype=np.float64)
        rng = np.random.default_rng(42)
        picks = {generate._sample(logits, temp=0.9, topk=2, rng=rng) for _ in range(20)}
        self.assertTrue(picks.issubset({1, 2}))

    def test_generate_response_clamps_alpha(self):
        with patch.object(generate, "ensure_loaded"), patch.object(
            generate, "_gen", side_effect=lambda q, a, **kw: f"out({a})"
        ):
            r_low = generate.generate_response("안녕", -5.0)
            self.assertEqual(r_low["alpha"], generate.ALPHA_MIN)
            self.assertEqual(r_low["merge"], f"out({generate.ALPHA_MIN})")

            r_high = generate.generate_response("안녕", 9.0)
            self.assertEqual(r_high["alpha"], generate.ALPHA_MAX)
            self.assertEqual(r_high["merge"], f"out({generate.ALPHA_MAX})")

    def test_generate_response_single_mode(self):
        with patch.object(generate, "ensure_loaded"), patch.object(
            generate, "_gen", side_effect=lambda q, a, **kw: f"out({a},{kw['temp']},{kw['topk']})"
        ):
            r = generate.generate_response("안녕", 0.3, mode="single", temp=0.7, topk=20)
            self.assertEqual(r["mode"], "single")
            self.assertEqual(r["merge"], "out(0.3,0.7,20)")
            self.assertNotIn("chat", r)
            self.assertNotIn("dark", r)

    def test_build_prompt_history_capped(self):
        self.assertEqual(generate._build_prompt("안녕"), "[질문] 안녕\n[답변]")
        hist = [
            {"q": "q1", "a": "a1"},
            {"q": "q2", "a": "a2"},
            {"q": "q3", "a": "a3"},
        ]
        p = generate._build_prompt("q4", hist)
        self.assertNotIn("q1", p)
        self.assertIn("[질문] q2\n[답변] a2", p)
        self.assertIn("[질문] q3\n[답변] a3", p)
        self.assertTrue(p.endswith("[질문] q4\n[답변]"))

    def test_generate_response_rejects_bad_layers(self):
        with patch.object(generate, "ensure_loaded"), patch.object(
            generate, "_layer_session", return_value=object()
        ):
            with self.assertRaises(ValueError):
                generate.generate_response("안녕", 0.5, layers=[0.5, 0.5])

        with patch.object(generate, "ensure_loaded"), patch.object(
            generate, "_layer_session", return_value=None
        ):
            with self.assertRaises(ValueError):
                generate.generate_response("안녕", 0.5, layers=[0.5] * generate.N_GROUPS)


if __name__ == "__main__":
    unittest.main()
