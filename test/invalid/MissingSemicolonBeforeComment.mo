// Expected error: Missing ";" (3:9)
model MissingSemicolonBeforeComment
  Real x /* Comment
    on several
    lines */
  // Another comment
equation
  x = 1;
end MissingSemicolonBeforeComment;
