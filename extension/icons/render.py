"""Render icons/logo.svg to the PNG sizes the manifest uses.

Usage (needs `pip install cairosvg`): python icons/render.py
"""
from pathlib import Path

import cairosvg

here = Path(__file__).parent
for size in (16, 32, 48, 128):
    cairosvg.svg2png(url=str(here / "logo.svg"), write_to=str(here / f"icon{size}.png"),
                     output_width=size, output_height=size)
    print(f"icon{size}.png")
