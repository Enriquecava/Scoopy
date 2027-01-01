require "test_helper"

class ProductTest < ActiveSupport::TestCase
  test "name must contain between 2 and 255 characters" do
    product = Product.new(name: "A")
    assert_not product.valid?
    assert_includes product.errors[:name], "is too short (minimum is 2 characters)"

    product.name = "A" * 256
    assert_not product.valid?
    assert_includes product.errors[:name], "is too long (maximum is 255 characters)"
  end
end
