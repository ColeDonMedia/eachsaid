# Rebuilds the logo and icon files from assets/eachsaid-logo-source.png (needs Pillow).
from pathlib import Path
from PIL import Image, ImageDraw

here = Path(__file__).parent
src = Image.open(here / 'eachsaid-logo-source.png').convert('RGBA')
alpha = src.getchannel('A')
alpha = alpha.crop(alpha.getbbox())
side = max(alpha.size)
square = Image.new('L', (side, side), 0)
square.paste(alpha, ((side - alpha.width) // 2, (side - alpha.height) // 2))

def mark(colour, size):
    out = Image.new('RGBA', (size, size), colour + (0,))
    out.putalpha(square.resize((size, size), Image.LANCZOS))
    return out

mark((0, 0, 0), 512).save(here / 'eachsaid-black.png', optimize=True)
mark((255, 255, 255), 512).save(here / 'eachsaid-white.png', optimize=True)

# App icon: the black mark on a white tile, so it shows on light and dark taskbars.
tile = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0))
ImageDraw.Draw(tile).rounded_rectangle((0, 0, 1023, 1023), radius=200, fill=(255, 255, 255, 255))
tile.alpha_composite(mark((0, 0, 0), 780), (122, 130))
tile.resize((256, 256), Image.LANCZOS).save(
    here / 'icon.ico', sizes=[(n, n) for n in (16, 24, 32, 48, 64, 128, 256)])
