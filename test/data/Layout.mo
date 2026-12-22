within Test;
model Layout
  "Code without indentation, spacing or line breaks"
  extends Base(a=1, b=2);
  parameter Real aVeryLongParameterName(min=0, max=100, start=50) =
    anotherVeryLongName + yetAnotherVeryLongName
    "Description";
  Real x, y;
  Real z[3] = {1, 2, 3};
  protected
  Real p;
  Integer i;
equation
  if x > 0 then
    y = 1;
  elseif x < 0 then
    y = -1;
  else
    y = 0;
  end if;
  x = (1 + 2) * 3 ^ 2;
  connect(a.b, c.d)
    annotation(Line(points={{0,0},{1,1}},
      color={0,0,127}));
initial equation
  x = 0;
algorithm
  for i in 1:3 loop
    z[i] := i;
  end for;
annotation(Icon(coordinateSystem(preserveAspectRatio=false)));
end Layout;
