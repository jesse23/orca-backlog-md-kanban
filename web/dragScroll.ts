// Scrolls the row of columns while a card is dragged near its left or right edge. The browser only does that for the
// innermost box that scrolls, which here is the list of cards in a column, so other columns would stay out of reach.
const EDGE = 56;
/** In pixels per second, right at the edge: about three columns of a narrow panel. */
const FASTEST = 650;
const SLOWEST = 120;
/** A browser repeats `dragover` while the card is held still. Without one for this long, the card has left the frame. */
const GONE_MS = 500;

let speed = 0;
let seen = 0;
let frame = 0;
let last = 0;

const row = () => document.querySelector<HTMLElement>("[data-motion-group]")?.parentElement;

function step(now: number) {
	const columns = row();
	if (!speed || !columns || performance.now() - seen > GONE_MS) {
		frame = 0;
		return;
	}
	// By time, not by frame, so a fast screen does not scroll faster.
	const moved = (speed * Math.min(now - last, 50)) / 1000;
	last = now;
	columns.scrollLeft += moved;
	frame = requestAnimationFrame(step);
}

function stop() {
	speed = 0;
}

export function scrollColumnsWhileDragging(): void {
	document.addEventListener("dragover", (event) => {
		const box = row()?.getBoundingClientRect();
		if (!box) return;
		const edge = Math.min(EDGE, box.width / 5);
		const left = edge - (event.clientX - box.left);
		const right = edge - (box.right - event.clientX);
		const near = Math.max(left, right);
		speed = near <= 0 ? 0 : Math.sign(right - left) * Math.max(SLOWEST, Math.min(1, near / edge) * FASTEST);
		seen = performance.now();
		if (speed && !frame) {
			last = performance.now();
			frame = requestAnimationFrame(step);
		}
	}, true);
	for (const end of ["drop", "dragend"]) document.addEventListener(end, stop, true);
}
