<template>
  <!-- The shop's table: a wooden top tilted away into the blurred back room
       (body.backdrop-tavern). Fixed behind the page, in front of the room. -->
  <ClientOnly>
    <Teleport to="body">
      <div class="tavern-table" aria-hidden="true">
        <div class="tavern-table__surface">
          <div class="tavern-table__top" />
          <div class="tavern-table__glare" />
          <div class="tavern-table__rim" />
          <div class="tavern-table__edge" />
        </div>
      </div>
    </Teleport>
  </ClientOnly>
</template>

<style scoped lang="scss">
// Planks of rough wood: SVG noise stretched along each plank and wavered by a
// second noise, each plank with its own seed, then coarse fibres and pale
// scratches over all. The plank noise is tiled in userSpace before the warp, so
// no seam shows where the tile repeats.
$wood: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='1200' height='540'><filter id='p0' filterUnits='userSpaceOnUse' primitiveUnits='userSpaceOnUse' x='-120' y='-60' width='1440' height='300'><feTurbulence x='0' y='0' width='1200' height='180' type='turbulence' baseFrequency='0.002 0.06' numOctaves='5' seed='11' stitchTiles='stitch'/><feTile result='g'/><feTurbulence x='0' y='0' width='1200' height='180' type='fractalNoise' baseFrequency='0.006 0.02' numOctaves='2' seed='31' stitchTiles='stitch'/><feTile result='w'/><feDisplacementMap in='g' in2='w' scale='9' xChannelSelector='R' yChannelSelector='G'/><feColorMatrix x='0' y='0' width='1200' height='180' values='0 0 0 0 0.400  0 0 0 0 0.160  0 0 0 0 0.100  1.6 0 0 0 -0.38'/></filter><rect y='0' width='1200' height='180' filter='url(%23p0)'/><rect x='380' y='0' width='5' height='180' fill='rgba(0,0,0,0.8)'/><rect y='168' width='1200' height='12' fill='rgba(0,0,0,0.85)'/><rect y='0' width='1200' height='3' fill='rgba(255,170,110,0.05)'/><filter id='p1' filterUnits='userSpaceOnUse' primitiveUnits='userSpaceOnUse' x='-120' y='120' width='1440' height='300'><feTurbulence x='0' y='180' width='1200' height='180' type='turbulence' baseFrequency='0.002 0.06' numOctaves='5' seed='5' stitchTiles='stitch'/><feTile result='g'/><feTurbulence x='0' y='180' width='1200' height='180' type='fractalNoise' baseFrequency='0.006 0.02' numOctaves='2' seed='25' stitchTiles='stitch'/><feTile result='w'/><feDisplacementMap in='g' in2='w' scale='9' xChannelSelector='R' yChannelSelector='G'/><feColorMatrix x='0' y='180' width='1200' height='180' values='0 0 0 0 0.320  0 0 0 0 0.128  0 0 0 0 0.080  1.6 0 0 0 -0.38'/></filter><rect y='180' width='1200' height='180' filter='url(%23p1)'/><rect x='930' y='180' width='5' height='180' fill='rgba(0,0,0,0.8)'/><rect y='348' width='1200' height='12' fill='rgba(0,0,0,0.85)'/><rect y='180' width='1200' height='3' fill='rgba(255,170,110,0.05)'/><filter id='p2' filterUnits='userSpaceOnUse' primitiveUnits='userSpaceOnUse' x='-120' y='300' width='1440' height='300'><feTurbulence x='0' y='360' width='1200' height='180' type='turbulence' baseFrequency='0.002 0.06' numOctaves='5' seed='23' stitchTiles='stitch'/><feTile result='g'/><feTurbulence x='0' y='360' width='1200' height='180' type='fractalNoise' baseFrequency='0.006 0.02' numOctaves='2' seed='43' stitchTiles='stitch'/><feTile result='w'/><feDisplacementMap in='g' in2='w' scale='9' xChannelSelector='R' yChannelSelector='G'/><feColorMatrix x='0' y='360' width='1200' height='180' values='0 0 0 0 0.460  0 0 0 0 0.184  0 0 0 0 0.115  1.6 0 0 0 -0.38'/></filter><rect y='360' width='1200' height='180' filter='url(%23p2)'/><rect x='140' y='360' width='5' height='180' fill='rgba(0,0,0,0.8)'/><rect y='528' width='1200' height='12' fill='rgba(0,0,0,0.85)'/><rect y='360' width='1200' height='3' fill='rgba(255,170,110,0.05)'/><filter id='f' x='0' y='0' width='100%' height='100%'><feTurbulence type='fractalNoise' baseFrequency='0.008 0.22' numOctaves='3' seed='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.02  0 0 0 0 0.01  0 0 0 0 0  3.2 0 0 0 -1.25'/></filter><rect width='100%' height='100%' filter='url(%23f)'/><filter id='s' x='0' y='0' width='100%' height='100%'><feTurbulence type='turbulence' baseFrequency='0.02 0.18' numOctaves='3' seed='8' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 0.45  0 0 0 0 0.24  0 0 0 0 0.15  3 0 0 0 -2.05'/></filter><rect width='100%' height='100%' filter='url(%23s)'/></svg>");

// Half the width of the table's far edge: a little wider than the shop's 1100px column.
$far-half: min(640px, 50%);

.tavern-table {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  height: 64vh;
  height: 64lvh;
  // Below the page, above the room on body::before; body::after's grain and
  // vignette still paint over it.
  z-index: -1;
  pointer-events: none;
  // Softens the clipped sides of the table; the wood inside is blurred less.
  filter: blur(1px);
  will-change: transform; // one GPU layer: the blur is painted once, not per scroll
}

// The tabletop seen from its near end: narrow at the back, past the screen edges in front.
.tavern-table__surface {
  position: absolute;
  inset: 0;
  overflow: hidden;
  clip-path: polygon(calc(50% - #{$far-half}) 0, calc(50% + #{$far-half}) 0, 125% 100%, -25% 100%);
  perspective: 380px;
  perspective-origin: 50% -40%;
}

.tavern-table__top {
  position: absolute;
  left: -70%;
  right: -70%;
  bottom: 3vh;
  height: 320%;
  transform-origin: 50% 100%;
  transform: rotateX(74deg);
  background:
    // the lights of the room caught in the old polish
    radial-gradient(6% 22% at 41% 52%, rgba(255, 168, 92, 0.1), transparent 70%),
    radial-gradient(7% 24% at 62% 50%, rgba(196, 42, 30, 0.14), transparent 70%),
    radial-gradient(40% 50% at 50% 55%, rgba($color-primary, 0.1), transparent 75%),
    // dark stain, deepest at the far end
    linear-gradient(180deg, rgba(3, 1, 1, 0.8) 35%, rgba(6, 2, 2, 0.6) 75%, rgba(6, 2, 2, 0.66)),
    $wood center bottom / 1200px 540px repeat;
  background-color: #100605;
  filter: blur(0.6px);
}

// Long, faint reflections of the candles, running towards the viewer.
.tavern-table__glare {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(2.5% 26% at 44% 22%, rgba(255, 168, 92, 0.06), transparent 75%),
    radial-gradient(3% 22% at 58% 26%, rgba(196, 42, 30, 0.08), transparent 75%),
    radial-gradient(40% 18% at 50% 0%, rgba($color-primary, 0.1), transparent 75%);
  filter: blur(6px);
}

// The far edge, a worn rim catching the haze.
.tavern-table__rim {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 2px;
  background: linear-gradient(90deg, transparent, rgba($color-primary, 0.35) 30%, rgba($color-accent, 0.12) 50%, rgba($color-primary, 0.35) 70%, transparent);
}

// The table's near edge, catching a red light.
.tavern-table__edge {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 3vh;
  background: linear-gradient(180deg, rgba(180, 60, 40, 0.18) 0, rgba(50, 10, 8, 0.9) 8%, #070202 40%, #020101 100%);
}
</style>
