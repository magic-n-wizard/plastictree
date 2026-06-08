# Plastic Growth

**Plastic Growth** is a small interactive HTML Canvas media artwork about plastic waste in the Anthropocene.

The work begins with a bright, almost cheerful landscape. When the viewer clicks or drags, a plastic bottle falls from that point and lands in the ground. It does not become a plant. Instead, the bottle itself fractures, splinters into shard-like fragments, darkens, sinks, and accumulates as sediment. As more bottles are planted, the bottom of the screen fills with dark plastic remains until the image, and eventually the title, is obscured.

## Concept

The piece treats plastic not as something that disappears after use, but as something that keeps transforming the environment after we stop looking at it.

- A click becomes an act of planting.
- The bottle grows by breaking apart, not by becoming alive.
- The remains do not leave the scene.
- Accumulation slowly covers the viewer's world.

## Interaction

- Click anywhere on the canvas to drop a bottle from that point.
- Drag across the canvas to drop multiple bottles.
- Use the bottom-right controls to pause or restart the work.

## Running Locally

This project has no build step and no external dependencies.

Open `index.html` directly in a browser, or run a local static server:

```bash
python3 -m http.server 58504
```

Then open:

```text
http://127.0.0.1:58504
```

## Files

- `index.html` - page structure
- `styles.css` - layout and interface styling
- `app.js` - canvas animation, interaction, and artwork logic
