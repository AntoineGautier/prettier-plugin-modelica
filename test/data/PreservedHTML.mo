model PreservedHTML
  "Preserved HTML tags nested in one another, and $ sequences in them"
  Real y;
equation
  y = time;
annotation(Documentation(
  info="<html>
<p><font color=\"red\"><code>x</code></font></p>
<p><code>a$$b</code> <code>x$&y</code> <code>p$'q</code></p>
</html>"));
end PreservedHTML;
