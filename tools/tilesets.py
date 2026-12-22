"""Which extracted image is which tile number in each tileset.

In the original, tile number N shows frame N+1 of the tileset symbol (frame 1 is empty).
The frame order inside each symbol can't be read from the .fla, so these tables are a
best guess based on file numbering, checked by rendering whole levels (render_level.py).
Each entry is (first_tile_number, first_media_id, count).
"""

TILESETS = {
    # trainingTiles_02..67 then trainingTilesBG_01..09
    "trainingTiles": [(1, 585, 66), (67, 651, 9)],
    # snow_tiles_01..125
    "snowTiles": [(1, 966, 125)],
    # jungle_tiles_1d_01..123
    "jungleTiles": [(1, 1091, 123)],
    # canyon_02..89 then canyon2_01..49
    "canyonTiles": [(1, 469, 88), (89, 660, 49)],
}


def tile_media(tileset):
    """Return {tile_number: media_id} for a tileset."""
    out = {}
    for first_tile, first_media, count in TILESETS[tileset]:
        for i in range(count):
            out[first_tile + i] = first_media + i
    return out
