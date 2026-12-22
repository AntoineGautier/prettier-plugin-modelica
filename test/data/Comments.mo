// Header comment
/* Block header */
within Test; // after within
// Before the class
package Comments
  "Comments in every position that used to swallow or drop code"
  // Leading comment of a class
  model Lists
    "Comments inside bracketed lists"
    // Line comments end the line of the item they follow
    Real x(
      start=1, // initial value
      fixed=true);
    Real y(start=1 /* initial value */, fixed=true);
    Pump pum(
      // Nominal conditions
      m_flow_nominal=1, // kg/s
      dp_nominal=1000 /* Pa */,
      // redeclare package Medium = Water,
      final allowFlowReversal=false)
      "Pump" // trailing declaration
      annotation(Placement(transformation(extent={{-10,-10},{10,10}})));
    Pump pum2(
      m_flow_nominal=1
      // dp_nominal=1000
      )
      "Last item commented out";
    parameter Real tab[:, 2] = {{0, 1}, // first row
      {1, 2}, // second row
      {2, 3}}; // last row
    parameter Real mat[2, 2] = [
      // x, y
      1, 2; // row 1
      3, 4
    ];
    parameter Real v[3] = {
      // leading comment
      1, 2, 3};
    parameter Real w[:] = {
      1, // one
      2, /* two */ 3
      // 4
      };
    extends Base(
      // why
      a=1,
      b=2 /* trailing */);
  equation
    y = f(
      a, // first
      b);
    x = g(
      h(
        x, // inner
        y), // outer
      z
      // last argument commented out
      );
  annotation(Icon(graphics={
    // background
    Rectangle(extent={{-100,-100},{100,100}}, // full
      lineColor={0,0,0}),
    /* a line */
    Line(points={{0,0},{1,1}})}),
    // doc below
    Documentation(info="<html>
  <p>x</p>
  </html>"));
  end Lists;

  model Expressions
    "Comments inside expressions"
    parameter Real k = 1 // unit
      "Description";
    parameter /* p */ Real a = 1;
    Real /* t */ b;
    parameter Real c = 2; // after the equal sign
    parameter Real d = if a > 0 // positive
      then 1 // one
      elseif a < 0
      then -1 // minus one
      else 0; // zero
    parameter Real e = if a > 0 // own line in an if-expression
      then 1
      else 0;
    Boolean ok = a == // comparison
      b;
  equation
    y = a + // first operand
      b + // second operand
      c; // third operand
    z = a ^ // power
      b;
    q = q1 + // own line in a sum
      q2 + q3;
    ok = a
    // own line before an operator
      and b // b
      or c; // c
    r = (a + // in parentheses
      b) * c;
    connect(a, b) // wire
      annotation(Line(points={{0,0},{1,1}}));
    connect(c, d); // plain
  algorithm
    (a, b) := f(
      x, // x
      y); // end
    (a, // first output
      b) := f(x);
    x := sum(
      {1,
        2, // two
        3});
  end Expressions;

  model Blocks
    "Comments around the keywords of block constructs"
  equation
    // on the section keyword
    // leading equation
    if a then // after then
      x = 1; // trailing equation
      // end of then body
    elseif b then // before then
      x = 2;
      // end of elseif body
    else // after else
      x = 3;
      // end of else body
    end if; // after end if
    if a then
      // nothing here
    else
      // nor here
    end if;
    for i in 1:2 loop // after loop
      // empty loop
    end for;
    when a then
      x = 1;
    elsewhen b then // after elsewhen
      x = 2;
      // end of elsewhen body
    end when;
    // end of equation section
  initial equation
    x = 0;
    // end of initial equation section
  algorithm
    // only comment in algorithm
    while x < 1 loop // before loop
      x := x + 1;
      // end of while body
    end while;
  end Blocks;

  model Sections
    "Comments at the boundaries of sections"
    Real x; // trailing element
    /* block on its own line */
    Real y "y"; /* trailing block */
    // end of public section
    protected
    // start of protected section
    Real z;
    // end of protected section
  equation
    x = 1;
  annotation(Icon()); // after annotation
  end Sections;

  model StartsWithSection
    "Description"
    // before the first section
    protected
    Real x;
  end StartsWithSection;

  model Empty
    // only a comment
  end Empty;

  type E = enumeration(
    // leading
    a "A", // first
    b /* second */)
    "E"; // after

  function f
    // after the name
    input Real x; // in
    output Real y; // out
    external "C" // language
      y = g(x); // call
  end f;

  model AfterOpener
    Real x
      annotation(/* inline */ Evaluate=true);
    Real y
      annotation(/* next to the parenthesis */
        Evaluate=true,
        Dialog(group="a"));
  annotation(Icon(graphics={Line(/* next to the parenthesis */
    points={{0,0},{1,1}},
    color={0,0,0})}));
  end AfterOpener;

  // last in package
end Comments; // after end
// End of file
