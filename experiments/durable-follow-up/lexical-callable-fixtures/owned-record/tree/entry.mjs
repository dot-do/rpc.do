const root = {};
(function (box) {
  observe(box.left);
  box.right = undefined;
  observe(box.right);
  (function (child) { child.value = 7; })(box.left || (box.left = {}));
  (function (child) { child.value = 7; })(box.right || (box.right = {}));
})(root);
(function (box) {
  (child => { observe(child.value); child.value = 11; })(box.left);
  (child => { observe(child.value); })(box.right);
})(root);
observe(root.left.value);
export const latest = root.left.value;
