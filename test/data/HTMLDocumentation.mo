model HTMLDocumentation
  "Only the info and revisions strings of Documentation that start with <html> are HTML (MLS 3.7, 18.5.1)"
  parameter Real k = 1
    annotation(Dialog(group="<html>Not   documentation</html>"));

  model Plain
  annotation(Documentation(info="Plain text, then <html>   as is</html>"));
  end Plain;

  model Concatenated
  annotation(Documentation(info="<html><p>" + "a   b</p></html>"));
  end Concatenated;

  Real y;
equation
  y = k * time;
annotation(Documentation(info="<html><p>Malformed</b>   kept as is</p></html>",
  revisions="<html>
<ul>
  <li>Formatted, although info could not be parsed</li>
</ul>
</html>"));
end HTMLDocumentation;
