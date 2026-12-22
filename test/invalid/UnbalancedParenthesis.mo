// Expected error: Missing ")" (4:39)
model UnbalancedParenthesis
  Real x
    annotation (Dialog(group="Inputs");
equation
  x = 1;
  annotation (Documentation(info="<html>
<p>Text</p>
</html>"));
end UnbalancedParenthesis;
