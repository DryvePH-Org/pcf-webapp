// How a pet gets back to its floor after someone picked it up and let go.
export type Ride = "hop" | "parol" | "lights" | "sleigh" | "balloon" | "car";
type Point = { x: number; y: number };

// closer than this it just hops back
const HOP_WITHIN = 70;
// it can only come down to its floor when it was let go at least this far above it
const COMES_DOWN_FROM = 110;

// The place it was let go decides, so a person can learn which ride they will get. `height` is where the hand was: 0 at
// the top of the window, 1 at the bottom. At Christmas: the top third floats down on a parol, the middle slides along a
// string of lights, the bottom is fetched by the sleigh. The rest of the year: a balloon, or a little car from the
// bottom. Below its own floor (the top bar on a phone) it can only be fetched.
export function chooseRide(from: Point, home: Point, height: number, christmas: boolean): Ride {
  if (Math.hypot(home.x - from.x, home.y - from.y) < HOP_WITHIN) return "hop";
  if (home.y - from.y < COMES_DOWN_FROM || height > 2 / 3) return christmas ? "sleigh" : "car";
  if (!christmas) return "balloon";
  return height < 1 / 3 ? "parol" : "lights";
}
