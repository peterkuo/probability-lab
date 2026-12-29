# Probability Lab (`probability-lab`)

Interactive offline probability & Law of Large Numbers laboratory powered by Web Crypto CSPRNG: Coin Binomial, Multi-Dice Convolution, Galton Pegboard, and Box–Muller Standard Normal distributions.

## Key Features
- **4 Classic Probability Experiments**: Run `+1`, `+100`, `+1,000`, or `+10,000` cumulative trials with adjustable parameters (`N` coins, `K` dice, `R` peg rows, or `B` normal bins).
- **Live Empirical vs Theoretical Overlay**: Pure SVG histogram overlaid with exact theoretical PMF/CDF bin probabilities, live Welford empirical vs theoretical Mean ($\mu$), SD ($\sigma$), and Max $|\Delta P|$ convergence tracking.
- **Portable & Classroom-Ready**: 18 languages, spreadsheet-safe UTF-8 BOM CSV export (`R190`), zero tracking, and standalone `offline.html`.

## Local Verification
```bash
node tools/prepare-preview.mjs
node --test tools/verify.mjs tools/prob.test.mjs
node tools/state-test.mjs
```

## License
MIT License — © 2026 TaiOne
