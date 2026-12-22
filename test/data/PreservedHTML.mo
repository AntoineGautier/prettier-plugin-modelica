model PreservedHTML
  "Preserved HTML tags nested in one another, $ sequences in them, and links"
  Real y;
equation
  y = time;
annotation(Documentation(info="<html>
<p><font color=\"red\"><code>x</code></font></p>
<p><code>a$$b</code> <code>x$&y</code> <code>p$'q</code></p>
<p>
  See
  <a href=\"modelica://Modelica.Media.Air.MoistAir.dynamicViscosity\">
    Modelica.Media.Air.MoistAir.dynamicViscosity</a>. However, for the typical
  range of temperatures, a linear function is enough.
</p>
<p>
  No space is added before a link that follows a parenthesis
  (<a href=\"modelica://Modelica.Media.Air\">Modelica.Media.Air</a>).
</p>
<p>
  <a name=\"Ref\" /> A self-closed anchor does not extend to the next link:
  <a href=\"#Ref\">
    Ref</a>.
</p>
<pre>
link in   <a href=\"#Ref\">preformatted
text</a>
</pre>
</html>"));
end PreservedHTML;
