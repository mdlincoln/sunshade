# When to open the shade

Find the last time any part of the sun could shine directly through the fully open window onto either eye. Use clear skies so fog lifting later cannot invalidate the result. Reflections and discomfort from a bright sky are separate problems.

## Measure once

Use the same length unit throughout. Sit in the usual position. Imagine a horizontal line from the midpoint between your eyes straight out, perpendicular to the glass. Mark where it hits the window with removable tape. This is the origin. Measure to the edges of **clear glass with the shade raised**, including any glass left exposed in adjacent panels.

| Symbol | Measurement | Your value |
|---|---|---|
| D | Horizontal depth from eyes to window, perpendicular to the pane | |
| H | From tape up to the top of the clear opening | |
| L | From tape left to the outer clear edge, facing out | |
| R | From tape right to the outer clear edge | |
| B | Signed height of the bottom edge relative to tape, negative below eye level | |
| F | Bearing looking straight out, clockwise from true north |  |

H also equals the top height above the floor minus seated eye height above the same floor. If the sill is below eye level, it does not limit sunlight from above the horizon. For a slanted pane, use a ray intersection with the actual plane instead.

Use the coordinates of the actual window and confirm the local time zone. Check the orientation of the pane using a floor plan aligned to true north or a known landmark directly ahead.

## Project the sun onto the window

For each local date, evaluate the [solar coordinates](https://aa.usno.navy.mil/faq/sun_approx) at each instant in the selected time zone. Use apparent elevation h and azimuth A. Both bearings must use true north. Convert angles to radians for standard trig functions.

For the center of the sun, let δ = A − F. Skip nighttime and directions behind the window (cos δ ≤ 0). The horizontal distance along the ray's compass direction to the glass is D / cos δ. The intersection relative to the tape is

    x = D tan δ                 positive to your right
    y = D tan h / cos δ         positive upward

Direct light is possible when −L ≤ x ≤ R and B ≤ y ≤ H. A head-on sun clears the top at h = atan(H / D). At 45° off axis the required elevation drops to atan(0.7071 H / D), provided the side edge has not already blocked it.

### Include the sun's edge

The [US Naval Observatory](https://aa.usno.navy.mil/faq/RST_defs) gives an average solar radius of 16 arcminutes. Allow ρ = 0.28° for a slightly conservative disk. A practical way to avoid dividing by small cosines is to use the unit direction components

    f = cos h cos δ       forward
    s = cos h sin δ       right
    u = sin h             up

For the measured window, count possible exposure if h ≥ −ρ, f > 0 and all four tests pass. These allow the center to miss each edge by up to ρ in angular distance.

    H f − D u ≥ −sin ρ × hypot(H, D)
    D u − B f ≥ −sin ρ × hypot(B, D)
    R f − D s ≥ −sin ρ × hypot(R, D)
    L f + D s ≥ −sin ρ × hypot(L, D)

This slightly overestimates exposure near corners. With ordinary indoor distances, the entire opening lies well forward of the eyes. A site-specific horizon can replace the level horizon if very early exposure matters.

## Derive one time per day

1. Evaluate the whole daylight period, including the afternoon. Use 10-second steps for a first pass and refine transitions if needed. A discrete scan can miss a brief grazing event. For extra coverage, add 0.05° to the angular allowance for this step size.
2. Combine exposure across all relevant windows and eye positions. For an eye shift q rightward and v upward, use L + q, R − q, H − v and B − v. Reduce D when leaning closer. For a conservative single rectangle with a sill below the eyes, use the closest normal distance, the lowest eye height and add lateral movement on both sides. Include both eyes.
3. Use the end of the **last** exposure interval. A frame or another building can briefly block the sun before it reappears. Ignoring narrow mullions and outside obstructions is a conservative first pass. If no exposure is possible, the shade can stay open all day. If exposure has already ended when work begins, open immediately.
4. Round up to the next five minutes initially. Validate on several clear days and adjust the allowance for normal movement as needed.

## Check at the desk

Move out of the beam and hold a matte white card vertically at the normal eye position facing the glass, with the shade up. Note the local date and time the last bright patch leaves the marked eye area, whether the boundary moved down or sideways, and whether the light returned. Check a lower, closer posture too. Avoid looking at the sun.

A descending shadow from the top lets you estimate H / D ≈ tan h / cos δ at that instant. A shadow arriving from the right gives R / D ≈ tan δ. These are center-of-sun approximations. Compare a few dates with the same limiting edge before changing measurements. A single observation cannot determine both the window direction and all dimensions.
