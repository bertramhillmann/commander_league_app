<template>
  <!-- The shop's table: a wooden plane tilted away into the blurred back room
       (body.backdrop-tavern). Fixed behind the page, in front of the room. -->
  <ClientOnly>
    <Teleport to="body">
      <div class="tavern-table" aria-hidden="true">
        <div class="tavern-table__top" />
        <div class="tavern-table__glare" />
        <div class="tavern-table__edge" />
      </div>
    </Teleport>
  </ClientOnly>
</template>

<style scoped lang="scss">
// Planks of wood grain: SVG noise stretched along each plank and wavered by a
// second noise, each plank with its own seed. The noise is tiled in userSpace
// before the warp, so no seam shows where the 1200px tile repeats.
$wood: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='1200' height='540'><filter id='p0' filterUnits='userSpaceOnUse' primitiveUnits='userSpaceOnUse' x='-120' y='-60' width='1440' height='300'><feTurbulence x='0' y='0' width='1200' height='180' type='fractalNoise' baseFrequency='0.0018 0.07' numOctaves='4' seed='11' stitchTiles='stitch'/><feTile result='g'/><feTurbulence x='0' y='0' width='1200' height='180' type='fractalNoise' baseFrequency='0.006 0.02' numOctaves='2' seed='31' stitchTiles='stitch'/><feTile result='w'/><feDisplacementMap in='g' in2='w' scale='12' xChannelSelector='R' yChannelSelector='G'/><feColorMatrix x='0' y='0' width='1200' height='180' values='0 0 0 0 0.550  0 0 0 0 0.220  0 0 0 0 0.130  1.6 0 0 0 -0.6'/></filter><rect y='0' width='1200' height='180' filter='url(%23p0)'/><rect x='380' y='0' width='4' height='180' fill='rgba(0,0,0,0.75)'/><rect y='175' width='1200' height='5' fill='rgba(0,0,0,0.8)'/><filter id='p1' filterUnits='userSpaceOnUse' primitiveUnits='userSpaceOnUse' x='-120' y='120' width='1440' height='300'><feTurbulence x='0' y='180' width='1200' height='180' type='fractalNoise' baseFrequency='0.0018 0.07' numOctaves='4' seed='5' stitchTiles='stitch'/><feTile result='g'/><feTurbulence x='0' y='180' width='1200' height='180' type='fractalNoise' baseFrequency='0.006 0.02' numOctaves='2' seed='25' stitchTiles='stitch'/><feTile result='w'/><feDisplacementMap in='g' in2='w' scale='12' xChannelSelector='R' yChannelSelector='G'/><feColorMatrix x='0' y='180' width='1200' height='180' values='0 0 0 0 0.440  0 0 0 0 0.176  0 0 0 0 0.104  1.6 0 0 0 -0.6'/></filter><rect y='180' width='1200' height='180' filter='url(%23p1)'/><rect x='930' y='180' width='4' height='180' fill='rgba(0,0,0,0.75)'/><rect y='355' width='1200' height='5' fill='rgba(0,0,0,0.8)'/><filter id='p2' filterUnits='userSpaceOnUse' primitiveUnits='userSpaceOnUse' x='-120' y='300' width='1440' height='300'><feTurbulence x='0' y='360' width='1200' height='180' type='fractalNoise' baseFrequency='0.0018 0.07' numOctaves='4' seed='23' stitchTiles='stitch'/><feTile result='g'/><feTurbulence x='0' y='360' width='1200' height='180' type='fractalNoise' baseFrequency='0.006 0.02' numOctaves='2' seed='43' stitchTiles='stitch'/><feTile result='w'/><feDisplacementMap in='g' in2='w' scale='12' xChannelSelector='R' yChannelSelector='G'/><feColorMatrix x='0' y='360' width='1200' height='180' values='0 0 0 0 0.632  0 0 0 0 0.253  0 0 0 0 0.149  1.6 0 0 0 -0.6'/></filter><rect y='360' width='1200' height='180' filter='url(%23p2)'/><rect x='140' y='360' width='4' height='180' fill='rgba(0,0,0,0.75)'/><rect y='535' width='1200' height='5' fill='rgba(0,0,0,0.8)'/></svg>");

.tavern-table {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  height: 52vh;
  height: 52lvh;
  // Below the page, above the room on body::before; body::after's grain and
  // vignette still paint over it.
  z-index: -1;
  pointer-events: none;
  overflow: hidden;
  perspective: 420px;
  perspective-origin: 50% -30%;
  will-change: transform; // one GPU layer: the blur is painted once, not per scroll
}

.tavern-table__top {
  position: absolute;
  left: -60%;
  right: -60%;
  bottom: 4vh;
  height: 220%;
  transform-origin: 50% 100%;
  transform: rotateX(72deg);
  background:
    // the lights of the room caught in the polish
    radial-gradient(6% 26% at 40% 30%, rgba(255, 168, 92, 0.2), transparent 70%),
    radial-gradient(5% 22% at 57% 34%, rgba($color-accent, 0.16), transparent 70%),
    radial-gradient(8% 30% at 66% 28%, rgba(196, 42, 30, 0.24), transparent 70%),
    radial-gradient(6% 24% at 27% 36%, rgba(196, 42, 30, 0.2), transparent 70%),
    radial-gradient(40% 60% at 50% 30%, rgba($color-primary, 0.18), transparent 75%),
    // dark stain
    linear-gradient(180deg, rgba(8, 2, 2, 0.35), rgba(5, 1, 1, 0.65)),
    $wood center bottom / 1200px 540px repeat;
  background-color: #140706;
  filter: blur(5px);
  // The far end of the table sinks into the dark.
  -webkit-mask-image: linear-gradient(to top, #000 30%, transparent 62%);
  mask-image: linear-gradient(to top, #000 30%, transparent 62%);
}

// Long reflections of the candles, running towards the viewer.
.tavern-table__glare {
  position: absolute;
  inset: 0;
  background:
    radial-gradient(2.2% 22% at 23% 30%, rgba(255, 168, 92, 0.1), transparent 75%),
    radial-gradient(3% 26% at 47% 26%, rgba(255, 168, 92, 0.12), transparent 75%),
    radial-gradient(2.5% 20% at 71% 32%, rgba(255, 168, 92, 0.1), transparent 75%),
    radial-gradient(4% 28% at 36% 24%, rgba(196, 42, 30, 0.14), transparent 75%),
    radial-gradient(4% 24% at 89% 34%, rgba(196, 42, 30, 0.12), transparent 75%),
    radial-gradient(50% 30% at 50% 6%, rgba($color-primary, 0.16), transparent 75%);
  filter: blur(6px);
}

// The table's near edge, catching a red light.
.tavern-table__edge {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 4vh;
  background: linear-gradient(180deg, rgba(214, 90, 60, 0.28) 0, rgba(70, 14, 10, 0.9) 7%, #0a0303 40%, #020101 100%);
  filter: blur(1.5px);
}
</style>
