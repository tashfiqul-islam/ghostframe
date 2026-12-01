// What the subset script is built from: the pinned upstream files and the glyph lists. inputsHash() is recorded in
// public/fonts/inputs.json by subset.ts and held by fonts.spec.ts, so a change here that did not regenerate the fonts fails.
import { createHash } from 'node:crypto'
import { GLYPHS, GLYPH_FACE_POINTS, SANS_GLYPHS } from './glyphs'

const GOOGLE_FONTS = 'https://raw.githubusercontent.com/google/fonts/5026800714d07231937d92eb4cceabf06e05d74e/ofl'
export const pins = {
  hanken: { url: `${GOOGLE_FONTS}/hankengrotesk/HankenGrotesk%5Bwght%5D.ttf`, sha256: '813b3f8fa0965405669a89b38e51bbefd95eef6b8e20d1cb2d8c10cce062662f' },
  jetbrains: { url: `${GOOGLE_FONTS}/jetbrainsmono/JetBrainsMono%5Bwght%5D.ttf`, sha256: '48715a42ec242c21e9f02692891e147d022299a52e48d5e413e1a942193ffeda' },
  hankenOfl: { url: `${GOOGLE_FONTS}/hankengrotesk/OFL.txt`, sha256: 'e02ccb89a86839b22feff7872ff5cc355cc0f58318d29eee20e2cf83a612f16d' },
  jetbrainsOfl: { url: `${GOOGLE_FONTS}/jetbrainsmono/OFL.txt`, sha256: 'b2fe5e8987594e9ffd1d2ca52a2f5d73eb8335243893c5d6254b5ad69269591d' },
  // JuliaMono v0.63.2's release archive; its LICENSE is the OFL text.
  julia: {
    url: 'https://github.com/cormullion/juliamono/releases/download/v0.63.2/JuliaMono-ttf.tar.gz',
    sha256: 'be6517295198ec5c92bdbaad42f4f6f8d83f921d80512b79f54fe036add95c0c'
  }
}
export const JULIA_REGULAR_SHA256 = '40a07da0d1601215eb6b89312eb44128a3e2f36675d3e1f518264bd391fc7023'
export const JULIA_LICENSE_SHA256 = 'bae3beff9e15f1a680c2764c4bbdb25b995b9bf539aeaf8467482a495c75ad0c'

// fontTools's version (site/mise.toml's fonts task pins the same; tasks.spec.ts holds the two together) and the arguments
// subset.ts passes it: a change to any of them changes the bytes, so the hash below covers them.
export const FONTTOOLS_VERSION = '4.69.1'
export const INSTANCER_AXES = { hanken: 'wght=400:800', jetbrains: 'wght=400:700' }
export const PYFTSUBSET_FLAGS = ['--no-hinting', '--flavor=woff2']
export const PYFTSUBSET_EXTRA = { hanken: [], jetbrains: ['--layout-features-=liga,calt'], glyphs: ['--layout-features='] } as const

/** sha256 of the pinned upstream hashes, the three glyph lists, fontTools's version and the arguments it is run with. */
export const inputsHash = () =>
  createHash('sha256')
    .update(
      JSON.stringify({
        pins,
        JULIA_REGULAR_SHA256,
        JULIA_LICENSE_SHA256,
        GLYPHS,
        SANS_GLYPHS,
        GLYPH_FACE_POINTS,
        FONTTOOLS_VERSION,
        INSTANCER_AXES,
        PYFTSUBSET_FLAGS,
        PYFTSUBSET_EXTRA
      })
    )
    .digest('hex')
