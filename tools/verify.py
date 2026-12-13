"""CI entry point: delegate to the register validator.

The ladder, evidence records and publication rules live in tools/register.py so
they can be unit tested in isolation; this wrapper keeps `python tools/verify.py`
as the documented command.
"""
import pathlib
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import register  # noqa: E402

def main(argv=None):
    """Run the register validator without executing it on module import."""
    try:
        return register.main(sys.argv[1:] if argv is None else argv)
    except register.RegisterError as error:
        print(f'register: {error}', file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
