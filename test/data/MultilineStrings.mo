model MultilineStrings
  "Layout around strings that contain newlines"
  // Every line fits
  Real a(unit="The total length of this string is larger than
    the print width but each of its lines fits", start=1);
  // The line after the newline does not fit
  Real b(
    unit="First line
    the arguments that follow the string do not fit on its last line",
    start=1,
    min=0);
  // The line between the two strings does not fit
  Real d(
    unit="First line
    second line, followed by another string",
    quantity="First line of that string
    second line");
  // Breaking the line in front of the string would not shorten its last line
  Real e(unit="First line
    the last line of this string is longer than the print width, whatever its layout");
  // A comment in front of the string must not end up inside it
  Real c(
    unit= // comment
    "First line
    second line");
initial equation
  // The line only overflows with the `);` that follows the arguments
  assert(
    a > b and b > c,
    "The condition is not satisfied, first line
    with its last argument, the last line of the call has 81 chars",
    level=lev1);
annotation(Foo(
  bar=baz(a="First line
  the argument that follows the string does not fit on its last line",
  b="second string", c=2)));
end MultilineStrings;
