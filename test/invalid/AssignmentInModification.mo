// Expected error: Syntax error near ":=", a modification uses "=" (3:20)
model AssignmentInModification
  parameter Real x := 1;
end AssignmentInModification;
