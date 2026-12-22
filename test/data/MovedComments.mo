model MovedComments
  "Comments that end up in another position, or that change the layout around them"
  Boolean ok = a == // before an operator
    b;
equation
  y = a + // before an operator
    b;
  y = f(
    a, // breaks the whole list
    b);
  when a then // before then
    x = 1;
  end when;
  /*
   * Gets a gutter,
   *
   * unless it has one
   */
  z = 1;
end MovedComments;
