// Formatted with the options set for this file in .prettierrc
package Options
    model Nested
        parameter Real aParameterWithALongName = 1 "Fits within 100 columns, not within 80";
    annotation(Documentation(
        info="<html>
    <p>Text</p>
    <ul>
        <li>See
        <a href=\"https://example.com\">the
            link</a></li>
    </ul>
    </html>"));
    end Nested;
annotation(Documentation(
    info="<html>
<ul>
    <li>This item fits within 100 columns, but it does not fit within 80 columns</li>
</ul>
</html>"));
end Options;
