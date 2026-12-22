final package KeptTokens
  type Unspecified = enumeration(:);

  type Empty = enumeration();

  type E = enumeration(
    a "A" annotation(Evaluate=true),
    b);

  type Vec = Real[3];

  import Modelica.Units.SI.*;
  import Modelica.Constants.{pi, e};

  function fd = der(f, x, y) "Partial derivative";

  replaceable model N
  end N constrainedby Base "Constrained";

  model M
    flow input Real y;
    Real[3] v;
    Real x "Description" + " in two parts";
    C c(
      redeclare type T = enumeration(
        c,
        d));
  equation
    x = 1
      "Equation"
      annotation(Evaluate=true);
    f(x) "Call";
    for i in 1:2 loop
    end for "For";
    when x > 0 then
    end when "When";
    if x > 0 then
    end if
      "If"
      annotation(Evaluate=true);
  algorithm
    while true loop
      break "Break";
    end while;
    return "Return";
    (a, b) := g(x) "Multiple outputs";
  end M;

  redeclare function extends g
    external "C" y = cg(x)
      annotation(Library="g");
  end g;
annotation(Dialog(enable=sum(x for x in y) > 0 "Description"),
  Icon(graphics={Text({{0,0},{1,1}},
    textString="Positional and named arguments")}));
end KeptTokens;
