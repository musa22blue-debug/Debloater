import { lesson, p, h, ul, code, warn, terms, table, check } from "../schema.js";

export const M7 = [
  lesson("L36", 7, 36, "Classes and objects: your own types", {
    blurb: "A class bundles data with the behaviour that belongs to it. This is how larger programs stay organised.",
    minutes: 12,
    outcome: "You can define a class, create independent objects from it, store data on each object, and call methods that use self.",
    objectives: [
      "Define a class and create objects from it",
      "Store data on an object's attributes",
      "Call a method and explain what self refers to",
    ],
    body: [
      p("A phone contact bundles a name, a number and actions such as call or message. In Python, a **class** lets you bundle data and the behaviour that belongs to it in the same place. Once you can write your own types, larger programs stop feeling like loose piles of variables."),
      h("Step 1 — Write a blueprint, then build objects"),
      p("A **class** is a blueprint. An **object** (also called an instance) is one thing built from that blueprint. One `Robot` class can build a hundred robots, and each robot is a separate object with its own identity."),
      code(`class Robot:
    def greet(self):
        return "beep"

r2 = Robot()
c3 = Robot()
print(r2.greet())
print(c3.greet())
print(r2 is c3)`, { title: "Two robots from one class", caption: "Both objects come from Robot. They behave the same because they share the class, but they are two different objects.", output: "beep\nbeep\nFalse" }),
      p("You create an object by calling the class name like a function: `Robot()`. The method `greet` is defined once on the class, so every robot knows how to use it."),
      check("What is the relationship between a class and an object?", ["A class is a blueprint; an object is one thing built from it", "An object is a blueprint; a class is one thing built from it", "They are two names for exactly the same value"], 0, "A class describes the shape and behaviour. Each object is a separate value built from that description, so one class can have many objects."),
      h("Step 2 — Give each object its own data"),
      p("You store data on an object with **attributes**: named values reached through a dot, like `counter.value`. Each object has its own copy of each attribute, so changing one counter does not change another."),
      code(`class Counter:
    def start(self):
        self.value = 0

    def bump(self):
        self.value += 1

a = Counter()
b = Counter()
a.start()
b.start()
a.bump()
a.bump()
print(a.value, b.value)`, { title: "Each counter keeps its own value", caption: "a was bumped twice and b was not. The two printed values show that each object stores its own state.", output: "2 0" }),
      check("When `bump` runs `self.value += 1`, which value changes?", ["A local variable that disappears after the call", "The value on every Counter object", "Only the value stored on the object that was called"], 2, "`self` points at the particular object that received the call. Here a.bump() changes only a, so b stays at 0."),
      h("Step 3 — self is the object that was called"),
      p("When you write `a.bump()`, Python automatically passes `a` into the method as the first argument. That first parameter is called **self**. It is how one method definition can work for every object in the class."),
      code(`class Lamp:
    def turn_on(self):
        self.lit = True
        return f"{self.name} is on: {self.lit}"

desk = Lamp()
desk.name = "Desk lamp"
print(desk.turn_on())`, { title: "self carries the object into the method", caption: "desk.turn_on() passes desk as self. The method reads desk.name and creates desk.lit on that same object.", output: "Desk lamp is on: True" }),
      p("`self` is not a reserved Python keyword. It is a strong convention: Python passes the object as the first parameter whatever you name it, and every Python reader expects the name `self`. Use it."),
      warn("Forgetting `self` in `def speak():` gives a TypeError about the wrong number of arguments. Forgetting `self.` when assigning, as in `value = 0`, creates a temporary local variable instead of an attribute. Reading an attribute before it has been set raises AttributeError."),
      h("Step 4 — Worked example: a Book that describes itself"),
      code(`class Book:
    def label(self):
        return f"{self.title} by {self.author}"

dune = Book()
dune.title = "Dune"
dune.author = "Herbert"
print(dune.label())`, { title: "Worked example: Book label", caption: "The Book blueprint has one method. Two attributes are attached to the dune object, and the method reads them through self.", output: "Dune by Herbert" }),
      table(["Line", "What happens"], [
        ["`class Book:`", "Defines a new class called Book. Nothing runs yet; it is only a blueprint."],
        ["`def label(self):`", "Defines a method. Python will pass the calling object as self."],
        ["`return f\"{self.title} by {self.author}\"`", "Reads two attributes from whichever Book called the method."],
        ["`dune = Book()`", "Creates a new Book object and stores it in the name dune."],
        ["`dune.title = \"Dune\"`", "Attaches a title attribute to the dune object only."],
        ["`print(dune.label())`", "Python passes dune as self, label returns the text, and print shows it."],
      ]),
      check("In `dune.label()`, what does `self` refer to inside `label`?", ["Book", "dune", "The string 'Dune'"], 1, "Python passes the object before the dot as the first argument. The object before the dot is dune, so self is dune."),
      h("What to remember"),
      ul("A class is a blueprint; an object is one instance built from it.", "Attributes store data on one object and are reached with a dot.", "A method is a function inside a class, and self is the object that was called.", "When you need many similar things with their own data and actions, reach for a class."),
    ],
    practice: {
      brief: "Define a `Book` class with a `label()` method that returns `title by author`. Create a book, set its title to `Dune` and author to `Herbert`, then print the label.",
      starter: `class Book:
    def label(self):
        # TODO: return "title by author"
        return ""

book = Book()
book.title = "Dune"
book.author = "Herbert"
print(book.label())`,
      solution: `class Book:
    def label(self):
        return f"{self.title} by {self.author}"

book = Book()
book.title = "Dune"
book.author = "Herbert"
print(book.label())`,
      checks: [
        { name: "Book is a class and book is an instance", test: "assert isinstance(book, Book), type(book)" },
        { name: "label uses the object's attributes", test: "assert book.label() == 'Dune by Herbert', book.label()" },
        { name: "The label is printed", test: "assert 'Dune by Herbert' in OUT, OUT" },
      ],
      hints: ["The method needs self as its first parameter.", "Read the attributes with self.title and self.author."],
    },
    quiz: [{
      q: "What is `self` inside a method?",
      options: ["The object the method was called on", "The class itself", "A required global variable", "The first argument the caller types"],
      answer: 0,
      why: "Python fills self automatically with the instance. That is how one method definition can work for every object of the class.",
    }],
    terms: [["class", "A blueprint that defines attributes and methods for objects."], ["object", "An instance created from a class."], ["method", "A function defined inside a class that receives self."]],
    video: { query: "python classes and objects explained beginners" },
  }),

  lesson("L37", 7, 37, "__init__, self and object state", {
    blurb: "Set up an object properly the moment it is created, with sensible defaults.",
    minutes: 11,
    outcome: "You can write an __init__ method with required and default values, give each object its own state, and explain how independent instances stay separate.",
    objectives: [
      "Write an __init__ that stores parameters as attributes",
      "Give attributes safe default values",
      "Show that each instance has its own state",
    ],
    body: [
      p("A new phone arrives with a language, a clock and a battery level already set. You do not configure it from zero every time. Python objects can start the same way: an **__init__** method puts a new object into a usable state the moment it is created."),
      h("Step 1 — Run setup when the object is created"),
      p("`__init__` is the **constructor**. When you call `Dog(\"Rex\", 3)`, Python creates a new object, passes it as `self`, and runs `__init__` with the other arguments. `__init__` stores incoming values as attributes and must not return a value."),
      code(`class Dog:
    def __init__(self, name, age):
        self.name = name
        self.age = age

rex = Dog("Rex", 3)
print(rex.name, rex.age)`, { title: "Setup at creation", caption: "The arguments passed to Dog are stored on the new object. The attributes exist immediately after the line runs.", output: "Rex 3" }),
      p("Inside `__init__`, `self.name = name` means “store the parameter `name` on this object under the attribute `name`”. Reading `rex.name` later returns `\"Rex\"` without calling anything extra."),
      check("When does the `__init__` method run?", ["Every time any method on the object is called", "When a new object is created", "Only when you write `obj.__init__()` yourself"], 1, "Creating an instance calls __init__ automatically with the instance and the arguments you gave. You almost never call it by hand."),
      h("Step 2 — Default values keep calls short"),
      p("Default values work in `__init__` exactly as they do in ordinary functions: write the required parameters first and the defaults after. A caller can then leave out a value and still get a sensible starting state."),
      code(`class Playlist:
    def __init__(self, name, public=False):
        self.name = name
        self.public = public

road = Playlist("Road trip")
work = Playlist("Focus", public=True)
print(road.name, road.public)
print(work.name, work.public)`, { title: "One required value, one default", caption: "Road trip takes the default public=False. Focus passes public=True as a keyword argument.", output: "Road trip False\nFocus True" }),
      check("You define `def __init__(self, name, public=False)`. You call `Playlist(public=True, name=\"Focus\")`. What happens?", ["It works, because keyword arguments match parameters by name", "It fails, because defaults must always come first", "It fails, because __init__ does not accept keyword arguments"], 0, "Keyword arguments can be given in any order as long as the names match. The default applies only when a value is missing."),
      h("Step 3 — Each instance gets its own state"),
      p("Every call to the class runs `__init__` again on a fresh object. That is why two objects never share state by accident. Be careful with mutable defaults such as `items=[]`: the same list would be created once and shared by every instance. Use `items=None` and make a new list inside the method instead."),
      code(`class Basket:
    def __init__(self, items=None):
        self.items = list(items) if items else []

    def add(self, item):
        self.items.append(item)

mine = Basket()
yours = Basket()
mine.add("apple")
print(mine.items)
print(yours.items)`, { title: "Two baskets, two lists", caption: "The None default is replaced by a fresh list for each basket. Adding to mine leaves yours empty.", output: "['apple']\n[]" }),
      p("If you want to copy a list passed in from outside, `list(items)` makes a shallow copy. That keeps the basket independent from later changes to the caller's list."),
      warn("Never write `def __init__(self, items=[]):` — every instance would share that one list. Do not set mutable state as a class attribute either; change it through one object and every object changes. And do not return a value from `__init__`; Python expects None."),
      h("Step 4 — Worked example: an Account with a default balance"),
      code(`class Account:
    def __init__(self, owner, balance=0):
        self.owner = owner
        self.balance = balance

    def deposit(self, amount):
        self.balance += amount

a = Account("Ada", 50)
b = Account("Grace")
a.deposit(25)
print(a.owner, a.balance)
print(b.owner, b.balance)`, { title: "Worked example: Account(owner, balance=0)", caption: "Ada starts with 50 and Grace takes the default 0. A deposit changes only Ada's balance.", output: "Ada 75\nGrace 0" }),
      table(["Line", "What happens"], [
        ["`a = Account(\"Ada\", 50)`", "Creates the first Account. __init__ runs with owner='Ada' and balance=50."],
        ["`b = Account(\"Grace\")`", "Creates a second, separate Account. balance takes the default 0."],
        ["`a.deposit(25)`", "Runs deposit with self=a. Only a.balance changes, from 50 to 75."],
        ["`print(a.owner, a.balance)`", "Reads Ada's attributes and prints 'Ada 75'."],
        ["`print(b.owner, b.balance)`", "Reads Grace's attributes and prints 'Grace 0'. Grace was never changed."],
      ]),
      check("After `b = Account(\"Grace\")` runs, what is `b.balance` before any deposit?", ["Nothing; balance does not exist until deposit runs", "0, because balance has a default value", "50, copied from the other account"], 1, "The default balance=0 is used when no value is passed. The two accounts are independent, so Grace does not copy Ada's 50."),
      h("What to remember"),
      ul("`__init__` runs automatically when a new object is created and sets up its attributes.", "Required parameters come first; defaults come after them.", "Each instance has its own attributes, so change one without fear of changing another.", "Use `None` as the default for a list or dictionary and create a fresh value inside `__init__`."),
    ],
    practice: {
      brief: "Define `Account(owner, balance=0)`. Create `a = Account(\"Ada\", 50)` and `b = Account(\"Grace\")`, then print `Ada 50` and `Grace 0`.",
      starter: `class Account:
    def __init__(self, owner, balance=0):
        # TODO: store owner and balance on self
        self.owner = ""
        self.balance = 0

a = Account("Ada", 50)
b = Account("Grace")
print(a.owner, a.balance)
print(b.owner, b.balance)`,
      solution: `class Account:
    def __init__(self, owner, balance=0):
        self.owner = owner
        self.balance = balance

a = Account("Ada", 50)
b = Account("Grace")
print(a.owner, a.balance)
print(b.owner, b.balance)`,
      checks: [
        { name: "Required and default values are stored", test: "assert (a.owner, a.balance) == ('Ada', 50) and (b.owner, b.balance) == ('Grace', 0), (a.owner, a.balance, b.owner, b.balance)" },
        { name: "Both objects print correctly", test: "assert 'Ada 50' in OUT and 'Grace 0' in OUT, OUT" },
      ],
      hints: ["__init__ receives self first, then the parameters.", "Set self.owner and self.balance from the parameters."],
    },
    quiz: [{
      q: "When does __init__ run?",
      options: ["Automatically when a new object is created", "Only when you call it explicitly", "Once per class, at import time", "When the object is deleted"],
      answer: 0,
      why: "Creating an instance calls __init__ with the instance and the arguments you passed, so the object is ready to use immediately.",
    }],
    terms: [["constructor", "The __init__ method that initialises a new object."], ["instance attribute", "Data stored on one particular object."], ["class attribute", "Data stored on the class and shared by its instances."]],
    video: { query: "python __init__ self classes explained" },
  }),

  lesson("L38", 7, 38, "Methods, properties and readable objects", {
    blurb: "Give objects behaviour, control access with properties, and make them print nicely.",
    minutes: 12,
    outcome: "You can write methods that update or report state, expose a computed value with @property, and make objects print in a readable form with __str__.",
    objectives: [
      "Write methods that change or report object state",
      "Use @property for a computed value",
      "Implement __str__ so printing an object is useful",
    ],
    body: [
      p("A banking app shows your balance, accepts a deposit and rejects nonsense such as a negative amount. An object can protect its own data and describe itself in the same way: methods change or report state, and special methods control how the object appears in text."),
      h("Step 1 — Methods that change or report state"),
      p("A **method** is a function that belongs to an object. Good methods do one job. A command method changes state and returns nothing; a query method returns information and changes nothing. Mixing both makes code harder to test and reason about."),
      code(`class Wallet:
    def __init__(self, owner, cash=0):
        self.owner = owner
        self.cash = cash

    def add(self, amount):
        if amount <= 0:
            raise ValueError("amount must be positive")
        self.cash += amount

    def summary(self):
        return f"{self.owner} has {self.cash} dollars"

w = Wallet("Ada", 10)
w.add(5)
print(w.summary())`, { title: "One method changes, one reports", caption: "add validates the amount before changing cash. summary only reads the state and returns a sentence.", output: "Ada has 15 dollars" }),
      check("Which method breaks the guideline that a method should do one job?", ["`update(self, amount)` changes a value and returns None", "`report(self)` returns a sentence without changing anything", "`save_and_email(self)` writes a file, sends mail and returns a receipt"], 2, "save_and_email mixes storage, messaging and reporting. Separate methods are easier to test, reuse and fix when one part changes."),
      h("Step 2 — @property: calculated values that stay fresh"),
      p("A **property** looks like an attribute but runs a method when it is read. Mark the method with `@property` and do not call it with parentheses. Use a property for a value calculated from other attributes, so it can never drift out of date."),
      code(`class Rectangle:
    def __init__(self, width, height):
        self.width = width
        self.height = height

    @property
    def area(self):
        return self.width * self.height

r = Rectangle(3, 4)
print(r.area)
r.width = 6
print(r.area)`, { title: "A property recomputes on every read", caption: "area is recalculated after width changes, so it is always correct. The call site reads it like a plain attribute.", output: "12\n24" }),
      check("How do you read a value exposed with `@property`?", ["`r.area` — without parentheses", "`r.area()` — with parentheses", "`r.get_area()` — with a getter call"], 0, "The decorator turns the method into a descriptor that runs when the attribute is read. Adding parentheses would try to call the returned number and raise TypeError."),
      p("Do not hide slow work in a property. Reading `obj.total` should be cheap and safe. If the value needs a file, a network call or a long loop, make it a normal method so the cost is visible at the call site."),
      h("Step 3 — __str__ makes print useful"),
      p("`print(obj)` uses the **__str__** method. Without it, Python prints something like `<__main__.Point object at 0x…>`, which tells a human nothing. `__repr__` is the developer-facing version used inside lists and debuggers. Return a string from both — never print inside them."),
      code(`class Point:
    def __init__(self, x, y):
        self.x = x
        self.y = y

    def __str__(self):
        return f"({self.x}, {self.y})"

    def __repr__(self):
        return f"Point({self.x}, {self.y})"

p = Point(2, 5)
print(p)
print([p, Point(0, 0)])`, { title: "print uses __str__, lists use __repr__", caption: "print(p) shows the friendly form from __str__. Printing a list shows each item's __repr__ form.", output: "(2, 5)\n[Point(2, 5), Point(0, 0)]" }),
      check("What is wrong with `def __str__(self): print(\"3x4 rectangle\")`?", ["Nothing; print returns the text for you", "__str__ must return a string, not print one", "__str__ can only return numbers"], 1, "Python expects __str__ to return a string. A method that only prints returns None, and print(obj) then fails with TypeError."),
      h("Step 4 — Worked example: a readable Rectangle"),
      code(`class Rectangle:
    def __init__(self, width, height):
        self.width = width
        self.height = height

    def area(self):
        return self.width * self.height

    def __str__(self):
        return f"{self.width}x{self.height} rectangle"

r = Rectangle(6, 4)
print(r)
print(r.area())`, { title: "Worked example: Rectangle with area and text", caption: "Here area is a normal method, so it needs parentheses. __str__ gives print a clear description.", output: "6x4 rectangle\n24" }),
      table(["Line", "What happens"], [
        ["`r = Rectangle(6, 4)`", "Creates a rectangle with width 6 and height 4."],
        ["`def area(self): return self.width * self.height`", "A normal method: it only runs when called."],
        ["`def __str__(self): return f\"{self.width}x{self.height} rectangle\"`", "Builds the human-readable text. No printing happens here."],
        ["`print(r)`", "print calls r.__str__() and shows '6x4 rectangle'."],
        ["`print(r.area())`", "The parentheses call area, which returns 24."],
      ]),
      warn("Calling a property with parentheses raises TypeError such as `'int' object is not callable`. Returning None from __str__ (for example by printing inside it) makes print(obj) fail. And changing attributes directly from outside bypasses validation in methods such as add, so keep state changes behind methods."),
      h("What to remember"),
      ul("Keep command methods and query methods separate: one changes state, the other reports it.", "Use `@property` for cheap values computed from other attributes; read it without parentheses.", "`__str__` controls print(obj) and must return a string; `__repr__` helps developers in lists and debuggers.", "A readable object makes every future debugging session easier."),
    ],
    practice: {
      brief: "Give `Rectangle` an `area()` method and a `__str__` that returns `3x4 rectangle`. Print the rectangle and its area.",
      starter: `class Rectangle:
    def __init__(self, width, height):
        self.width = width
        self.height = height

    def area(self):
        # TODO: return width times height
        return 0

    def __str__(self):
        # TODO: return something like "3x4 rectangle"
        return "rectangle"

r = Rectangle(3, 4)
print(r)
print(r.area())`,
      solution: `class Rectangle:
    def __init__(self, width, height):
        self.width = width
        self.height = height

    def area(self):
        return self.width * self.height

    def __str__(self):
        return f"{self.width}x{self.height} rectangle"

r = Rectangle(3, 4)
print(r)
print(r.area())`,
      checks: [
        { name: "area() returns 12", test: "assert r.area() == 12, r.area()" },
        { name: "str() is readable", test: "assert str(r) == '3x4 rectangle', str(r)" },
        { name: "Both lines print", test: "assert '3x4 rectangle' in OUT and '12' in OUT, OUT" },
      ],
      hints: ["area is a method here, so call it with parentheses.", "__str__ must return a string, not print one."],
    },
    quiz: [{
      q: "How do you read a value exposed with @property?",
      options: ["Without parentheses: obj.area", "With parentheses: obj.area()", "With get(): obj.get('area')", "Only inside the class"],
      answer: 0,
      why: "A property is accessed like an attribute. The method runs behind the scenes, but the call site has no parentheses.",
    }],
    terms: [["method", "A function defined inside a class."], ["property", "A method exposed as an attribute with @property."], ["dunder", "A double-underscore method such as __str__ that Python calls implicitly."]],
    video: { query: "python class methods properties __str__ explained" },
  }),

  lesson("L39", 7, 39, "Inheritance and composition", {
    blurb: "Share behaviour between classes — and know when to plug objects together instead.",
    minutes: 12,
    outcome: "You can build a subclass that inherits and overrides behaviour, extend a parent method with super(), and choose composition when 'has a' fits better than 'is a'.",
    objectives: [
      "Create a subclass that inherits from a parent",
      "Override a method and call the parent version with super()",
      "Explain when composition is the better design",
    ],
    body: [
      p("A bicycle, a motorbike and a van all have a top speed and can be described the same way, yet a van is not a bicycle. When classes share behaviour, you have two tools: inheritance, which says “is a kind of”, and composition, which says “has a”. Choosing the right one keeps a program easy to change."),
      h("Step 1 — Build a child class"),
      p("**Inheritance** lets one class build on another. The child class receives the parent's attributes and methods, and can add new ones or **override** a method by defining it again. Write the parent in brackets: `class Dog(Animal):`. Use inheritance only when the child genuinely is a kind of the parent."),
      code(`class Animal:
    def __init__(self, name):
        self.name = name

    def speak(self):
        return "..."

class Dog(Animal):
    def speak(self):
        return f"{self.name} says woof"

rex = Dog("Rex")
print(rex.name)
print(rex.speak())
print(isinstance(rex, Animal))`, { title: "Dog inherits from Animal", caption: "Dog reuses Animal's __init__ without writing it again, overrides speak, and still counts as an Animal.", output: "Rex\nRex says woof\nTrue" }),
      check("Which sentence passes the “is a” test for inheritance?", ["A car has an engine", "A car is a kind of vehicle", "A car uses a steering wheel"], 1, "Inheritance fits when the child is a kind of the parent. A car has an engine, which is a has-a relation and belongs to composition."),
      h("Step 2 — Extend a parent method with super()"),
      p("`super()` gives access to the parent class. Calling `super().__init__(name)` runs the parent's setup so its attributes exist, then the child adds its own. Calling `super().speak()` reuses the parent's result and lets the child extend it instead of replacing it."),
      code(`class Animal:
    def __init__(self, name):
        self.name = name

    def speak(self):
        return f"{self.name} makes a sound"

class Puppy(Animal):
    def __init__(self, name, age):
        super().__init__(name)
        self.age = age

    def speak(self):
        return super().speak() + " (tiny)"

pip = Puppy("Pip", 1)
print(pip.name, pip.age)
print(pip.speak())`, { title: "super() reuses the parent's work", caption: "The puppy stores its name through Animal's setup, then adds age. Its speak extends the parent sentence instead of rewriting it.", output: "Pip 1\nPip makes a sound (tiny)" }),
      check("Why call `super().__init__(name)` inside `Puppy.__init__`?", ["To run Animal's setup so self.name exists", "To create a second, separate Animal object", "To stop Puppy from overriding speak"], 0, "If Puppy skipped the parent constructor, self.name would never be set. super() runs the parent's init on the same object, then Puppy adds age."),
      h("Step 3 — Composition: has a instead of is a"),
      p("**Composition** means one object holds another and passes work to it. A car has an engine: the car's `start` method calls the engine's `start`. The engine can be swapped for a different one without rewriting the car. When “is a” feels like a stretch, or when inheritance chains grow deep, use composition."),
      code(`class Engine:
    def start(self):
        return "engine running"

class Car:
    def __init__(self):
        self.engine = Engine()

    def start(self):
        return "car: " + self.engine.start()

print(Car().start())`, { title: "A car has an engine", caption: "Car stores an Engine object. Calling start on the car forwards the call to its engine and adds its own prefix.", output: "car: engine running" }),
      check("A `Car` object stores an `Engine` object and calls `self.engine.start()`. What is this design called?", ["Inheritance", "Composition", "Overriding"], 1, "The car is not a kind of engine; it has an engine and delegates work to it. That is composition."),
      h("Step 4 — Worked example: a Cat is an Animal"),
      code(`class Animal:
    def __init__(self, name):
        self.name = name

    def speak(self):
        return "..."

class Cat(Animal):
    def speak(self):
        return f"{self.name} says meow"

ada = Cat("Ada")
print(ada.name)
print(ada.speak())`, { title: "Worked example: Cat overrides speak", caption: "Cat inherits Animal's __init__ and replaces only speak. The name comes from the parent.", output: "Ada\nAda says meow" }),
      table(["Line", "What happens"], [
        ["`class Animal:`", "Defines the parent with a constructor and a generic speak method."],
        ["`class Cat(Animal):`", "Declares that Cat inherits from Animal."],
        ["`def speak(self):` inside Cat", "Overrides the parent method for cats only."],
        ["`ada = Cat(\"Ada\")`", "Uses Animal.__init__ because Cat does not define its own; self.name becomes 'Ada'."],
        ["`print(ada.name)`", "Reads the attribute set by the parent constructor."],
        ["`print(ada.speak())`", "Calls Cat's version and prints 'Ada says meow'."],
      ]),
      warn("If a child defines `__init__` and forgets `super().__init__(...)`, the parent's attributes are missing and later methods fail with AttributeError. Spell overridden method names exactly; a typo creates a new method instead of overriding. Avoid deep chains of three or more levels — a change at the top can break behaviour at the bottom in surprising ways."),
      h("What to remember"),
      ul("Inheritance means “is a kind of”; the child reuses and can override parent behaviour.", "Call `super()` to reuse the parent's setup or extend a parent method.", "Composition means “has a”; hold another object and delegate work to it.", "When “is a” feels forced, choose composition."),
    ],
    practice: {
      brief: "Create a `Cat` that inherits from `Animal` and overrides `speak()` to return `Ada says meow`. Print it.",
      starter: `class Animal:
    def __init__(self, name):
        self.name = name

    def speak(self):
        return "..."

class Cat(Animal):
    # TODO: override speak() to return "<name> says meow"
    pass

print(Cat("Ada").speak())`,
      solution: `class Animal:
    def __init__(self, name):
        self.name = name

    def speak(self):
        return "..."

class Cat(Animal):
    def speak(self):
        return f"{self.name} says meow"

print(Cat("Ada").speak())`,
      checks: [
        { name: "Cat is an Animal", test: "assert isinstance(Cat('Ada'), Animal), 'Cat must inherit from Animal'" },
        { name: "speak is overridden", test: "assert Cat('Ada').speak() == 'Ada says meow', Cat('Ada').speak()" },
        { name: "The result is printed", test: "assert 'Ada says meow' in OUT, OUT" },
      ],
      hints: ["class Cat(Animal): is the inheritance syntax.", "The name attribute is set by Animal.__init__."],
    },
    quiz: [{
      q: "When is inheritance the right choice?",
      options: ["When the child genuinely is a kind of the parent", "Whenever two classes share any code", "When the child needs one method from the parent", "Whenever you want fewer files"],
      answer: 0,
      why: "The “is a” test keeps inheritance honest. Sharing a helper is better handled by composition or a plain function.",
    }],
    terms: [["inheritance", "Building a class on top of another class."], ["override", "Replacing a parent method in a subclass."], ["composition", "Building an object from other objects it holds."]],
    video: { query: "python inheritance composition super explained" },
  }),

  lesson("L40", 7, 40, "Dataclasses and organising a project", {
    blurb: "Less boilerplate for data-holding classes, and a folder layout that scales past one file.",
    minutes: 11,
    outcome: "You can define a dataclass with typed fields and safe defaults, compare and sort instances, and split a small project into modules with a clear entry point.",
    objectives: [
      "Create a dataclass with typed fields and defaults",
      "Get equality and a readable repr for free",
      "Split code into modules with a clear entry point",
    ],
    body: [
      p("Many classes mostly hold data: a task has a title and a done flag, a student has a name and a list of scores. Writing the constructor, the readable text and the equality check by hand is repeatable boilerplate. Python's **dataclass** writes all three for you."),
      h("Step 1 — Let @dataclass write the boilerplate"),
      p("Import `dataclass` from the standard library and put `@dataclass` directly above the class. Each field is written as a name with a type hint. Python then generates `__init__` (the constructor), `__repr__` (readable printing) and `__eq__` (field-by-field equality)."),
      code(`from dataclasses import dataclass

@dataclass
class Task:
    title: str
    done: bool = False

a = Task("Read lesson 40")
b = Task("Read lesson 40")
print(a)
print(a == b)`, { title: "A dataclass in five lines", caption: "Two tasks with the same field values print clearly and compare equal, with no __init__ or __eq__ written by hand.", output: "Task(title='Read lesson 40', done=False)\nTrue" }),
      check("What does `@dataclass` generate for a class by default?", ["`__init__`, `__repr__` and `__eq__`", "Only `__init__`", "A database table and a command-line menu"], 0, "The decorator writes the constructor, a readable repr and field-based equality. That is exactly the boilerplate data classes usually need."),
      h("Step 2 — Defaults and fresh lists"),
      p("Default fields follow the same rule as function parameters: fields without defaults come first. For a field that holds a list or dictionary, use `field(default_factory=list)`. Writing `scores: list = []` would create one list and share it across every instance. A dataclass can still have its own methods."),
      code(`from dataclasses import dataclass, field

@dataclass
class Student:
    name: str
    scores: list = field(default_factory=list)

    def average(self):
        return sum(self.scores) / len(self.scores) if self.scores else 0

s = Student("Ada", [90, 80])
print(s.name, s.average())
print(s)`, { title: "A default factory for lists", caption: "Each Student gets a fresh scores list. The average method is an ordinary method that reads the fields.", output: "Ada 85.0\nStudent(name='Ada', scores=[90, 80])" }),
      check("Why use `field(default_factory=list)` instead of `scores: list = []`?", ["The dataclass syntax forbids any list default", "Each student should get its own list, not one shared list", "It sorts the scores automatically"], 1, "A plain [] default is evaluated once when the class is defined, so every instance would share the same list. default_factory calls list() for each new object."),
      h("Step 3 — Split a growing project into modules"),
      p("A project becomes easier to navigate when each file has one clear responsibility. Put reusable helpers in a module (a `.py` file), import them from a `main.py` entry point, and keep tests in their own `test_*.py` file. Guard the start of the program with `if __name__ == \"__main__\":` so that importing the file does not run the program."),
      code(`# tracker/tasks.py
def count_done(tasks):
    return sum(1 for task in tasks if task["done"])

# main.py
print(count_done([{"done": True}, {"done": False}, {"done": True}]))`, { title: "One helper module and one entry point", caption: "count_done lives in its own module and does one job. main.py calls it and prints 2. The __name__ guard keeps imports from starting the app.", output: "2" }),
      check("Why wrap the start of a program in `if __name__ == \"__main__\":`?", ["So variables become private", "So importing the file does not start the program", "So Python runs the file faster"], 1, "When another file imports your module, __name__ is the module name, not '__main__'. The guard lets the file be both a reusable module and a runnable script."),
      h("Step 4 — Worked example: comparing and sorting dataclasses"),
      code(`from dataclasses import dataclass

@dataclass
class Task:
    title: str
    done: bool = False
    priority: int = 1

tasks = [Task("Ship it", priority=2), Task("Plan it", done=True, priority=3)]
print(tasks[0])
print(tasks[0] == Task("Ship it", priority=2))
order = sorted(tasks, key=lambda t: t.priority, reverse=True)
print([t.title for t in order])`, { title: "Worked example: dataclass equality and sorting", caption: "Equality compares every field. sorted with a key orders the tasks by priority while the objects stay intact.", output: "Task(title='Ship it', done=False, priority=2)\nTrue\n['Plan it', 'Ship it']" }),
      table(["Line", "What happens"], [
        ["`@dataclass class Task:`", "Fields: title (required), done (default False), priority (default 1)."],
        ["`tasks = [Task(...), Task(...)]`", "Creates two separate Task objects with different fields."],
        ["`print(tasks[0])`", "Uses the generated __repr__ to show every field."],
        ["`tasks[0] == Task(\"Ship it\", priority=2)`", "Compares field by field; all three fields match, so it prints True."],
        ["`sorted(tasks, key=lambda t: t.priority, reverse=True)`", "Sorts by the priority field, highest first, without changing the Task class."],
      ]),
      warn("A mutable default such as `scores: list = []` shares one list across instances; use `field(default_factory=list)`. Putting a default field before a required one raises TypeError at import time. And type hints in a dataclass are not checked when the program runs — they document intent and help editors, but they do not validate values."),
      h("What to remember"),
      ul("`@dataclass` writes `__init__`, `__repr__` and `__eq__` from the fields you declare.", "Use `field(default_factory=list)` for mutable defaults so each instance gets a fresh value.", "Split code into modules with one job each, and guard the start with `if __name__ == \"__main__\":`.", "Start with one file; split when responsibilities start to collide."),
    ],
    practice: {
      brief: "Define a `Task` dataclass with `title` and `done=False`. Create `Task(\"Ship it\")` and print its title and done flag.",
      starter: `from dataclasses import dataclass

@dataclass
class Task:
    title: str
    # TODO: the default should be False, not True
    done: bool = True

task = Task("Ship it")
print(task.title, task.done)`,
      solution: `from dataclasses import dataclass

@dataclass
class Task:
    title: str
    done: bool = False

task = Task("Ship it")
print(task.title, task.done)`,
      checks: [
        { name: "The dataclass stores defaults", test: "assert task.title == 'Ship it' and task.done is False, task" },
        { name: "Printing is readable", test: "assert 'Ship it' in repr(task) and 'done' in repr(task), repr(task)" },
        { name: "The values are printed", test: "assert 'Ship it False' in OUT, OUT" },
      ],
      hints: ["The decorator is @dataclass, directly above the class.", "Type hints are required for dataclass fields."],
    },
    quiz: [{
      q: "What does @dataclass generate for you?",
      options: ["__init__, __repr__ and __eq__", "Only __init__", "A database table", "A command-line interface"],
      answer: 0,
      why: "The decorator writes the constructor, a readable repr, and equality based on the fields — the boilerplate you would otherwise repeat.",
    }],
    terms: [["dataclass", "A class decorated with @dataclass that generates common data methods."], ["default_factory", "A dataclass field option that creates a fresh mutable default per instance."], ["entry point", "The file or block that starts a program, often guarded by if __name__ == \"__main__\"."]],
    video: { query: "python dataclasses explained beginners" },
  }),
];
